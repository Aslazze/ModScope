import json
from io import BytesIO

from backend import archives
from backend.archives import analyze_archive

from .fixtures import fabric_jar, forge_jar, jar


def scan(raw, name="sample.jar"):
    return analyze_archive(BytesIO(raw), len(raw), name, "0")


def test_fabric_all_kinds_alias_and_metadata():
    result = scan(fabric_jar(
        "mod_one", "2.1+build", name="Modèle", environment="client", provides=["api_one"],
        depends={"api_lib": [">=1 <3", "4.x"]}, recommends={"rec_mod": "*"},
        suggests={"sug_mod": "*"}, breaks={"bad_mod": "<1"}, conflicts={"soft_mod": "*"},
    ))
    assert not result.issues
    mod, = result.mods
    assert (mod.key, mod.id, mod.name, mod.version, mod.loader, mod.side, mod.provides) == (
        "0:0", "mod_one", "Modèle", "2.1+build", "Fabric", "client", ["api_one"],
    )
    assert [item.kind for item in mod.dependencies] == ["required", "optional", "optional", "incompatible", "incompatible"]
    assert mod.dependencies[0].ranges == [">=1 <3", "4.x"]
    assert mod.dependencies[0].source.endswith("fabric.mod.json · depends.api_lib")


def test_forge_multiple_mods_and_manifest():
    result = scan(forge_jar())
    assert not result.issues
    tools, core = result.mods
    assert tools.version == "2.4.0"
    assert core.version == "2.1.0"
    assert tools.archive == core.archive
    assert tools.loader == "Forge"
    assert [item.kind for item in tools.dependencies] == ["required", "required", "optional"]
    assert tools.dependencies[1].side == "client"


def test_legacy_declared_relationships_are_conditional():
    doc = {"modList": [
        {"modid": "older", "name": "Ancien", "version": "1.0", "useDependencyInformation": True,
         "requiredMods": ["olderlib@[1,2)"], "dependencies": ["olderlib", "extras"]},
        {"modid": "silent", "requiredMods": ["unused"]},
    ]}
    result = scan(jar({"mcmod.info": json.dumps(doc)}))
    older, silent = result.mods
    assert [(link.kind, link.target, link.conditional) for link in older.dependencies] == [
        ("required", "olderlib", True), ("optional", "olderlib", True), ("optional", "extras", True),
    ]
    assert not silent.dependencies
    assert result.issues[0].code == "legacy_metadata"


def test_embedded_fabric_archives_and_unlisted_jar():
    raw = fabric_jar("container", jars=[{"file": "lib/inner.jar"}], _nested={
        "lib/inner.jar": fabric_jar("inner"),
        "lib/unlisted.jar": fabric_jar("unlisted"),
    })
    result = scan(raw, "out.jar")
    assert [mod.id for mod in result.mods] == ["container", "inner"]
    assert result.mods[1].source == "out.jar!/lib/inner.jar!/fabric.mod.json"
    assert result.mods[0].archive == result.mods[1].archive


def test_embedded_forge_archive_and_library():
    from .fixtures import FORGE_TOML

    raw = jar({
        "META-INF/mods.toml": FORGE_TOML,
        "META-INF/jarjar/metadata.json": '{"jars":[{"path":"META-INF/jarjar/inner.jar"},{"path":"META-INF/jarjar/lib.jar"}]}',
        "META-INF/jarjar/inner.jar": jar({"META-INF/mods.toml": '[[mods]]\nmodId="embedded"\nversion="4"'}),
        "META-INF/jarjar/lib.jar": jar({"Example.class": b"not executed"}),
    })
    result = scan(raw)
    assert not result.issues
    assert [mod.id for mod in result.mods] == ["forge_tools", "forge_core", "embedded"]


def test_corrupt_unsupported_and_unreadable_are_distinct():
    assert scan(b"broken").issues[0].code == "corrupt"
    assert scan(jar({"quilt.mod.json": "{}"})).issues[0].code == "unsupported"
    assert scan(jar({"META-INF/neoforge.mods.toml": ""})).issues[0].code == "unsupported"
    assert scan(jar({"fabric.mod.json": "{"})).issues[0].code == "invalid_metadata"
    assert scan(jar({"fabric.mod.json": '{"a":1,"a":2}'})).issues[0].code == "invalid_metadata"
    assert scan(jar({"META-INF/mods.toml": "[broken"})).issues[0].code == "invalid_metadata"
    assert scan(fabric_jar("mod_one"), "sample.zip").issues[0].code == "unsupported"


def test_bad_member_crc_and_central_directory_are_detected():
    raw = bytearray(fabric_jar("sample"))
    central = raw.find(b"PK\x01\x02")
    raw[central + 16] ^= 255
    assert scan(bytes(raw)).issues[0].code == "invalid_metadata"
    raw[central] = 0
    assert scan(bytes(raw)).issues[0].code == "corrupt"


def test_limits_and_invalid_nested_path(monkeypatch):
    raw = fabric_jar("large")
    monkeypatch.setattr(archives, "MAX_FILE", len(raw) - 1)
    assert scan(raw).issues[0].code == "limit"
    monkeypatch.setattr(archives, "MAX_FILE", 1_000_000)
    monkeypatch.setattr(archives, "MAX_DESCRIPTOR", 10)
    assert scan(raw).issues[0].code == "limit"
    monkeypatch.setattr(archives, "MAX_DESCRIPTOR", 1_000_000)
    result = scan(fabric_jar("bounded", jars=[{"file": "../escape.jar"}]))
    assert result.issues[0].code == "invalid_metadata"
    assert [mod.id for mod in result.mods] == ["bounded"]


def test_partial_forge_recovery():
    result = scan(jar({"META-INF/mods.toml": '[[mods]]\nmodId="valid"\n[[mods]]\ndisplayName="Absent id"'}))
    assert [mod.id for mod in result.mods] == ["valid"]
    assert result.issues[0].source.endswith("mods[2]")
