"""Read bounded descriptors directly from ZIP streams, without extracting files."""

import json
import re
import struct
import tomllib
import zlib
from io import BytesIO
from typing import BinaryIO
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile

from .i18n import tr
from .models import ArchiveResult, Declaration, Issue, Mod

MIB = 1024 * 1024
MAX_FILE = 256 * MIB
MAX_DESCRIPTOR = MIB
MAX_CENTRAL_DIRECTORY = 8 * MIB
MAX_ENTRIES = 32_000
MAX_NESTED_FILES = 96
MAX_NESTED_BYTES = 48 * MIB
MAX_DEPTH = 3
MAX_ARCHIVE_MODS = 256
MAX_ARCHIVE_RELATIONS = 2048
MAX_ARCHIVE_ISSUES = 256

FABRIC = "fabric.mod.json"
FORGE = "META-INF/mods.toml"
LEGACY = "mcmod.info"
JARJAR = "META-INF/jarjar/metadata.json"
MOD_ID = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}")
FABRIC_KINDS = {
    "depends": "required",
    "recommends": "optional",
    "suggests": "optional",
    "breaks": "incompatible",
    "conflicts": "incompatible",
}
READ_ERRORS = (
    BadZipFile, OSError, EOFError, RuntimeError, ValueError,
    LookupError, struct.error, zlib.error, RecursionError,
)


class LimitError(ValueError):
    pass


class UnsupportedArchive(ValueError):
    pass


def check_directory(data: BinaryIO, size: int) -> int:
    tail_size = min(size, 65557)
    data.seek(size - tail_size)
    tail = data.read(tail_size)
    index = tail.rfind(b"PK\x05\x06")
    if index < 0 or index + 22 > len(tail):
        raise BadZipFile(tr("Fin du répertoire ZIP introuvable."))
    _, disk, start_disk, local_count, count, length, offset, comment = struct.unpack_from(
        "<4s4H2IH", tail, index
    )
    if tail[index - 20:index - 16] == b"PK\x06\x07" or count == 65535 or length == 0xFFFFFFFF or offset == 0xFFFFFFFF:
        raise UnsupportedArchive(tr("Archives ZIP64 hors périmètre."))
    if disk or start_disk or count != local_count:
        raise UnsupportedArchive(tr("Archives ZIP multi-volume hors périmètre."))
    if length > MAX_CENTRAL_DIRECTORY or count > MAX_ENTRIES:
        raise LimitError(tr("Répertoire ZIP trop volumineux."))
    if index + 22 + comment != len(tail) or offset + length != size - tail_size + index:
        raise BadZipFile(tr("Répertoire ZIP incohérent."))
    data.seek(offset)
    central = data.read(length)
    position = 0
    for _ in range(count):
        if position + 46 > length or central[position:position + 4] != b"PK\x01\x02":
            raise BadZipFile(tr("En-tête ZIP central invalide."))
        name_size, extra_size, comment_size = struct.unpack_from("<3H", central, position + 28)
        position += 46 + name_size + extra_size + comment_size
    if position != length:
        raise BadZipFile(tr("Longueur du répertoire ZIP incohérente."))
    return count


def read_entry(archive: ZipFile, name: str, limit: int) -> bytes:
    item = archive.getinfo(name)
    if item.file_size > limit or item.compress_size > limit + 65536:
        raise LimitError(tr("Taille de l’entrée au-delà de la limite."))
    if item.flag_bits & 1 or item.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
        raise UnsupportedArchive(tr("Entrée ZIP chiffrée ou compression non prise en charge."))
    with archive.open(item, "r") as stream:
        raw = stream.read(limit + 1)
    if len(raw) > limit:
        raise LimitError(tr("Taille décompressée au-delà de la limite."))
    if len(raw) != item.file_size:
        raise BadZipFile(tr("Taille d’entrée ZIP incohérente."))
    return raw


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(tr("Clé JSON dupliquée."))
        result[key] = value
    return result


def descriptor(archive: ZipFile, name: str):
    raw = read_entry(archive, name, MAX_DESCRIPTOR).decode("utf-8-sig")
    return tomllib.loads(raw) if name == FORGE else json.loads(raw, object_pairs_hook=unique_object)


def object_value(value) -> dict:
    if not isinstance(value, dict):
        raise ValueError("Objet attendu.")
    return value


def list_value(value, maximum: int) -> list:
    if not isinstance(value, list):
        raise ValueError("Liste attendue.")
    if len(value) > maximum:
        raise LimitError(tr("Trop d’éléments dans la liste."))
    return value


def label(value, maximum: int, empty: bool = False) -> str:
    if not isinstance(value, str) or len(value) > maximum or (not empty and not value.strip()):
        raise ValueError("Valeur textuelle invalide ou trop longue.")
    if any(ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF for char in value):
        raise ValueError(tr("Caractère de contrôle ou Unicode invalide."))
    return value


def mod_id(value) -> str:
    if not isinstance(value, str) or not MOD_ID.fullmatch(value):
        raise ValueError("Identifiant de mod invalide.")
    return value


def fabric_mod(doc, source):
    doc = object_value(doc)
    schema = doc.get("schemaVersion", 0)
    if type(schema) is not int or schema != 1:
        raise UnsupportedArchive(tr("Seul fabric.mod.json de schéma 1 est pris en charge."))
    identifier = mod_id(doc.get("id"))
    side = {"*": "both", "client": "client", "server": "server"}.get(label(doc.get("environment", "*"), 10))
    if side is None:
        raise ValueError(tr("Environnement Fabric inconnu."))
    dependencies = []
    for field, kind in FABRIC_KINDS.items():
        values = object_value(doc.get(field, {}))
        if len(values) > MAX_ARCHIVE_RELATIONS:
            raise LimitError(tr("Trop de déclarations de dépendance."))
        for target, value in values.items():
            ranges = list_value(value, 24) if isinstance(value, list) else [value]
            if not ranges:
                raise ValueError(tr("Plage de versions Fabric vide."))
            dependencies.append(Declaration(
                target=mod_id(target), kind=kind,
                ranges=[label(term, 160) for term in ranges],
                source=f"{source} · {field}.{target}", rule=tr("Fabric : champ {0}", field),
            ))
    return Mod(
        key="", id=identifier, name=label(doc.get("name") or identifier, 200),
        version=label(doc.get("version"), 160), loader="Fabric", archive="", source=source, side=side,
        provides=list(dict.fromkeys(mod_id(alias) for alias in list_value(doc.get("provides", []), 32))),
        dependencies=dependencies,
    )


def implementation_version(archive, names):
    manifest = "META-INF/MANIFEST.MF"
    if manifest not in names:
        return ""
    try:
        body = read_entry(archive, manifest, MAX_DESCRIPTOR).replace(b"\r\n", b"\n")
        main = body.split(b"\n\n", 1)[0].replace(b"\n ", b"")
        for line in main.decode("utf-8").splitlines():
            key, _, value = line.partition(":")
            if key.lower() == "implementation-version":
                return label(value.strip(), 160)
    except READ_ERRORS:
        return ""
    return ""


def forge_mod(entry, doc, source, manifest_version):
    entry = object_value(entry)
    identifier = mod_id(entry.get("modId"))
    table = object_value(doc.get("dependencies", {}))
    client_only = doc.get("clientSideOnly", False)
    if type(client_only) is not bool:
        raise ValueError(tr("clientSideOnly attend un booléen."))
    dependencies = []
    for position, dependency in enumerate(list_value(table.get(identifier, []), MAX_ARCHIVE_RELATIONS), 1):
        dependency = object_value(dependency)
        target = mod_id(dependency.get("modId"))
        mandatory = dependency.get("mandatory")
        side = label(dependency.get("side", "BOTH"), 10).lower()
        if type(mandatory) is not bool or side not in ("both", "client", "server"):
            raise ValueError(tr("Dépendance Forge : mandatory ou side invalide."))
        dependencies.append(Declaration(
            target=target, kind="required" if mandatory else "optional",
            ranges=[label(dependency.get("versionRange", ""), 160, empty=True)], side=side,
            source=f"{source} · dependencies.{identifier}[{position}]",
            rule=f"Forge : mandatory={str(mandatory).lower()}, side={side.upper()}",
        ))
    version = label(entry.get("version", "1"), 160)
    if version == "${file.jarVersion}" and manifest_version:
        version = manifest_version
    return Mod(
        key="", id=identifier, name=label(entry.get("displayName") or identifier, 200),
        version=version, archive="", source=f"{source} · mods.{identifier}",
        loader="Forge", side="client" if client_only else "both", dependencies=dependencies,
    )


def old_forge_mod(entry, source):
    entry = object_value(entry)
    identifier = mod_id(entry.get("modid"))
    dependencies = []
    if entry.get("useDependencyInformation") is True:
        for field in ("requiredMods", "dependencies", "dependants"):
            for declaration in list_value(entry.get(field, []), MAX_ARCHIVE_RELATIONS):
                target, _, version = label(declaration, 230).partition("@")
                dependencies.append(Declaration(
                    target=mod_id(target), kind="required" if field == "requiredMods" else "optional",
                    ranges=[label(version, 160, empty=True)], conditional=True,
                    source=f"{source} · {identifier}.{field}",
                    rule=tr("Forge historique : {0}, à condition que @Mod.useMetadata soit actif", field),
                ))
    return Mod(
        key="", id=identifier, name=label(entry.get("name") or identifier, 200),
        version=label(entry.get("version", ""), 160, empty=True), loader="Forge",
        archive="", source=f"{source} · {identifier}", dependencies=dependencies,
    )


class Scanner:
    def __init__(self, archive_key: str):
        self.archive_key = archive_key
        self.result = ArchiveResult()
        self.nested_files = 0
        self.remaining_nested_bytes = MAX_NESTED_BYTES
        self.relations = 0

    def issue(self, code, level, message, source):
        if len(self.result.issues) < MAX_ARCHIVE_ISSUES:
            self.result.issues.append(Issue(code=code, level=level, message=message, source=source))

    def error(self, exc, source, zip_context=False):
        if isinstance(exc, LimitError):
            self.issue("limit", "warning", str(exc), source)
        elif isinstance(exc, UnsupportedArchive):
            self.issue("unsupported", "warning", str(exc), source)
        else:
            detail = str(exc) if type(exc) is ValueError else ""
            detail = detail if len(detail) < 160 else ""
            message = tr("Archive ZIP illisible.") if zip_context else tr("Métadonnées illisibles ou invalides.")
            self.issue("corrupt" if zip_context else "invalid_metadata", "error", f"{message} {detail}".strip(), source)

    def add(self, mod):
        if len(self.result.mods) >= MAX_ARCHIVE_MODS or self.relations + len(mod.dependencies) > MAX_ARCHIVE_RELATIONS:
            raise LimitError("Trop de mods ou de relations dans cette archive.")
        self.relations += len(mod.dependencies)
        mod.archive = self.archive_key
        mod.key = f"{self.archive_key}:{len(self.result.mods)}"
        self.result.mods.append(mod)

    def modern_forge(self, archive, names, source):
        doc = object_value(descriptor(archive, FORGE))
        if "META-INF/neoforge.mods.toml" in names:
            raise UnsupportedArchive(tr("Descripteur Forge ambigu en présence de NeoForge."))
        items = list_value(doc.get("mods"), MAX_ARCHIVE_MODS)
        if not items:
            raise ValueError("Le descripteur Forge ne contient aucun mod.")
        manifest_version = implementation_version(archive, names)
        for index, item in enumerate(items, 1):
            try:
                self.add(forge_mod(item, doc, source, manifest_version))
            except READ_ERRORS as exc:
                self.error(exc, f"{source} · mods[{index}]")

    def legacy(self, archive, source):
        doc = descriptor(archive, LEGACY)
        items = doc.get("modList") if isinstance(doc, dict) else doc
        if not list_value(items, MAX_ARCHIVE_MODS):
            raise ValueError("mcmod.info ne contient aucun mod.")
        for index, item in enumerate(items, 1):
            try:
                self.add(old_forge_mod(item, source))
            except READ_ERRORS as exc:
                self.error(exc, f"{source} · modList[{index}]")
        self.issue("legacy_metadata", "info", tr("Forge historique : dépendances éventuelles dans les annotations Java, non analysées."), source)

    def nested(self, archive, records, key, source, depth):
        paths = set()
        for row in list_value(records, MAX_NESTED_FILES):
            path = label(object_value(row).get(key), 220)
            if (
                any(part in ("", ".", "..") for part in path.split("/"))
                or "\\" in path or ":" in path or not path.lower().endswith(".jar")
            ):
                raise ValueError("Chemin interne de JAR invalide.")
            if path in paths:
                continue
            paths.add(path)
            if depth >= MAX_DEPTH or self.nested_files >= MAX_NESTED_FILES or self.remaining_nested_bytes <= 0:
                raise LimitError(tr("Limite d’analyse des JAR embarqués atteinte."))
            self.nested_files += 1
            nested_source = f"{source}!/{path}"
            try:
                raw = read_entry(archive, path, self.remaining_nested_bytes)
                self.remaining_nested_bytes -= len(raw)
                self.scan(BytesIO(raw), len(raw), nested_source, depth + 1)
            except READ_ERRORS as exc:
                self.error(exc, nested_source)

    def scan(self, data, size, source, depth=0):
        try:
            count = check_directory(data, size)
            with ZipFile(data, "r") as archive:
                entries = archive.infolist()
                if len(entries) != count:
                    raise BadZipFile(tr("Nombre d’entrées ZIP incohérent."))
                names = {item.filename for item in entries}
                if len(names) != len(entries):
                    raise BadZipFile(tr("Plusieurs entrées ZIP de même nom."))
                self.read_metadata(archive, names, source, depth)
        except READ_ERRORS as exc:
            self.error(exc, source, zip_context=True)

    def read_metadata(self, archive, names, source, depth):
        if FABRIC in names:
            origin = f"{source}!/{FABRIC}"
            try:
                doc = object_value(descriptor(archive, FABRIC))
                self.add(fabric_mod(doc, origin))
                self.nested(archive, doc.get("jars", []), "file", source, depth)
            except READ_ERRORS as exc:
                self.error(exc, origin)
        forge = FORGE if FORGE in names else LEGACY if LEGACY in names else None
        if forge:
            origin = f"{source}!/{forge}"
            try:
                if forge == FORGE:
                    self.modern_forge(archive, names, origin)
                else:
                    self.legacy(archive, origin)
            except READ_ERRORS as exc:
                self.error(exc, origin)
        if JARJAR in names and FORGE in names:
            try:
                doc = object_value(descriptor(archive, JARJAR))
                self.nested(archive, doc.get("jars", []), "path", source, depth)
            except READ_ERRORS as exc:
                self.error(exc, f"{source}!/{JARJAR}")
        if not forge and FABRIC not in names and not depth:
            self.issue("unsupported", "warning", tr("Aucun descripteur Fabric ou Forge pris en charge."), source)


def analyze_archive(data: BinaryIO, size: int, name: str, key: str) -> ArchiveResult:
    scanner = Scanner(key)
    if not name.lower().endswith(".jar"):
        scanner.issue("unsupported", "warning", "Extension .jar attendue.", name)
    elif size > MAX_FILE:
        scanner.issue("limit", "warning", tr("Archive au-delà de la limite de 256 Mio."), name)
    else:
        scanner.scan(data, size, name)
    return scanner.result
