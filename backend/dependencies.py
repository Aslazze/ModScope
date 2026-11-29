from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Literal

from .i18n import tr
from .models import Analysis, Declaration, Effect, Impact, Issue, Mod, Profile, Relation
from .versions import matches

RUNTIMES = {"Fabric": {"minecraft", "java", "fabricloader"}, "Forge": {"minecraft", "java", "forge"}}
MAX_CANDIDATE_CHECKS = 48


@dataclass
class Inventory:
    analysis: Analysis
    available: dict[str, tuple[str, ...]]


def applicable(side, profile: Profile) -> bool:
    return side == "both" or side == profile.side


def resolve(
    mod: Mod, dependency: Declaration, key: str, profile: Profile, candidates: list[Mod],
) -> tuple[Relation, tuple[str, ...]]:
    fields = dict(**dependency.model_dump(), key=key, owner=mod.key)
    if not applicable(mod.side, profile) or not applicable(dependency.side, profile):
        return Relation(**fields, status="inactive", explanation=tr("Déclaration hors du profil {0}.", profile.side)), ()

    kind = dependency.kind
    runtime = dependency.target in RUNTIMES[mod.loader]
    if runtime:
        version = getattr(profile, dependency.target).strip()
        if not version:
            return Relation(**fields, status="external", explanation=tr("Composant externe : renseignez sa version dans le profil.")), ()
        verdict = matches(mod.loader, version, dependency.ranges)
    else:
        if not candidates:
            if dependency.conditional:
                status = "unverified"
            else:
                status = {"required": "missing", "optional": "optional_missing", "incompatible": "clear"}[kind]
            return Relation(**fields, status=status, explanation=tr("Aucun fournisseur de cet identifiant dans l’inventaire du loader et du profil.")), ()
        if len(candidates) > MAX_CANDIDATE_CHECKS:
            return Relation(**fields, status="ambiguous", explanation=tr("Trop de fournisseurs concurrents pour vérifier cette déclaration.")), ()
        checks = [(item.key, matches(mod.loader, item.version, dependency.ranges)) for item in candidates]
        eligible = tuple(candidate for candidate, verdict in checks if verdict is not False)
        if len(candidates) > 1:
            return Relation(
                **fields, status="ambiguous",
                explanation=tr("{0} fournisseurs déclarent cet identifiant. Le choix du loader est indéterminé.", len(candidates)),
            ), eligible
        fields["provider"], verdict = checks[0]
        version = candidates[0].version
    if dependency.conditional:
        status, reason = "unverified", tr("L’activation par l’annotation Java reste à vérifier.")
    elif verdict is None:
        status, reason = "unverified", tr("Non vérifié : comparaison de version indéterminée pour « {0} ».", version or tr("Inconnue"))
    elif kind == "incompatible":
        status = "declared" if verdict else "clear"
        reason = (tr("La version {0} correspond à la plage déclarée comme incompatible.", version)
                  if verdict else tr("La version {0} est hors de la plage déclarée comme incompatible.", version))
    else:
        status = "matched" if verdict else "mismatch"
        reason = (tr("La version {0} satisfait la plage demandée.", version)
                  if verdict else tr("La version {0} est hors de la plage demandée.", version))
    providers = (fields["provider"],) if not runtime and verdict is not False and fields.get("provider") else ()
    return Relation(**fields, status=status, explanation=reason), providers


def build_inventory(analysis_id: str, profile: Profile, files: int, mods: list[Mod], issues: list[Issue]) -> Inventory:
    issues = list(issues)
    providers = defaultdict(list)
    actual_ids = defaultdict(list)
    for mod in mods:
        if not applicable(mod.side, profile):
            continue
        actual_ids[mod.loader, mod.id].append(mod)
        for name in {mod.id, *mod.provides}:
            providers[mod.loader, name].append(mod)
    for (loader, identifier), candidates in sorted(providers.items()):
        if len(candidates) > 1:
            duplicate = len(actual_ids[loader, identifier]) > 1
            sources = " / ".join(mod.source for mod in candidates[:3])
            if len(candidates) > 3:
                sources += " / " + tr("{0} autre(s) fournisseur(s)", len(candidates) - 3)
            issues.append(Issue(
                code="duplicate_id" if duplicate else "ambiguous_alias", level="warning",
                message=tr("{0} : plusieurs mods fournissent « {1} ».", loader, identifier),
                source=sources,
                mods=[mod.key for mod in candidates],
            ))
    if len({mod.loader for mod in mods}) > 1:
        issues.append(Issue(
            code="mixed_loaders", level="warning", message=tr("L’inventaire contient des mods Fabric et Forge. Les relations sont résolues par loader."),
            source="fabric.mod.json / META-INF/mods.toml / mcmod.info",
        ))

    relations = []
    available = {}
    for mod in mods:
        for index, dependency in enumerate(mod.dependencies):
            key = f"{mod.key}/{index}"
            candidates = providers[mod.loader, dependency.target]
            relation, eligible = resolve(mod, dependency, key, profile, candidates)
            relations.append(relation)
            if eligible:
                available[key] = eligible
            status = relation.status
            if status in ("missing", "mismatch", "declared"):
                level: Literal["error", "warning", "info"] = "warning"
                if dependency.kind == "required":
                    level = "error"
                issues.append(Issue(
                    code=status, level=level, source=relation.source,
                    message=f"{mod.name} → {relation.target}. {relation.explanation}",
                    mods=[mod.key] + ([relation.provider] if relation.provider else []),
                ))
    return Inventory(Analysis(
        id=analysis_id, profile=profile, files=files, mods=mods, relations=relations, issues=issues,
    ), available)


def propagate(inventory: Inventory, removed: set[str], certain: bool):
    reverse = defaultdict(list)
    remaining = {}
    for relation in inventory.analysis.relations:
        providers = inventory.available.get(relation.key, ())
        if relation.kind != "required" or not providers or (certain and relation.status != "matched"):
            continue
        remaining[relation.key] = len(providers)
        for provider in providers:
            reverse[provider].append(relation)

    unavailable = set(removed)
    queue = deque(sorted(removed))
    predecessor = {}
    lost = []
    while queue:
        provider = queue.popleft()
        for relation in reverse[provider]:
            remaining[relation.key] -= 1
            if remaining[relation.key] or relation.owner in removed:
                continue
            lost.append(relation.key)
            if relation.owner not in unavailable:
                predecessor[relation.owner] = (provider, relation.key)
                unavailable.add(relation.owner)
                queue.append(relation.owner)
    return predecessor, set(lost), unavailable


def simulate(inventory: Inventory, key: str) -> Impact:
    mods = inventory.analysis.mods
    selected = next((mod for mod in mods if mod.key == key), None)
    if selected is None:
        raise KeyError(key)
    removed = {mod.key for mod in mods if mod.archive == selected.archive}
    definite, lost, _ = propagate(inventory, removed, certain=True)
    potential, maybe_lost, unavailable = propagate(inventory, removed, certain=False)
    direct = []
    indirect = []
    for mod in mods:
        certain = mod.key in definite
        predecessors = definite if certain else potential
        if mod.key not in predecessors:
            continue
        path = [mod.key]
        while path[-1] in predecessors:
            path.append(predecessors[path[-1]][0])
        effect = Effect(mod=mod.key, cause=predecessors[mod.key][1], path=list(reversed(path)), certain=certain)
        (direct if len(path) == 2 else indirect).append(effect)

    optional, cleared = [], []
    touched = set(unavailable)
    for relation in inventory.analysis.relations:
        if relation.owner in removed:
            continue
        candidates = inventory.available.get(relation.key, ())
        if relation.kind == "optional" and candidates and all(candidate in unavailable for candidate in candidates):
            optional.append(relation.key)
            touched.add(relation.owner)
        if relation.status == "declared" and relation.provider in removed:
            cleared.append(relation.key)
            touched.add(relation.owner)
    return Impact(
        selected=key, removed=[mod.key for mod in mods if mod.key in removed],
        direct=direct, indirect=indirect, newly_missing=sorted(lost), possible_missing=sorted(maybe_lost - lost),
        optional=optional, cleared=cleared, unaffected=[mod.key for mod in mods if mod.key not in touched],
    )
