import re

from .i18n import tr
from .models import Analysis, Impact


def escape(value: str) -> str:
    value = " ".join(value.splitlines())
    return re.sub(r"([\\`*_{}\[\]()#+\-.!|<>~&])", r"\\\1", value)


def markdown(analysis: Analysis, impact: Impact | None) -> str:
    mods = {mod.key: mod for mod in analysis.mods}
    relations = {relation.key: relation for relation in analysis.relations}

    def relation_line(key: str) -> str:
        item = relations[key]
        ranges = f" {tr('ou').upper()} ".join(term or tr("Toute version") for term in item.ranges)
        return (
            f"- {escape(mods[item.owner].name)} → {escape(item.target)} · "
            f"{escape(ranges)} · `{item.kind}` / `{item.status}`\n"
            f"  - {escape(item.explanation)} {escape(item.rule)}. {tr('Source')} — {escape(item.source)}"
        )

    lines = [
        tr("# MODSCOPE · Rapport local"), "",
        tr("- Profil : {0}", analysis.profile.side),
        f"- {tr('Archives')} : {analysis.files}",
        f"- Mods : {len(analysis.mods)}",
        tr("- Relations déclarées : {0}", len(analysis.relations)),
        tr("- Signalements : {0}", len(analysis.issues)), "",
        tr("Analyse statique des métadonnées importées. Le comportement en jeu reste à vérifier."), "",
        tr("## Inventaire"), "",
    ]
    for field in ("minecraft", "java", "fabricloader", "forge"):
        version = getattr(analysis.profile, field)
        if version:
            lines.insert(3, f"- {field} : {escape(version)}")
    lines.extend(
        f"- **{escape(mod.name)}** ({escape(mod.id)}) · {escape(mod.version or tr('Inconnue'))} · {mod.loader}\n"
        f"  - {tr('Source')} — {escape(mod.source)}"
        for mod in analysis.mods
    )
    lines += ["", tr("## Signalements"), ""]
    lines.extend(f"- **{item.level}** {escape(item.message)} · {escape(item.source)}" for item in analysis.issues)
    if not analysis.issues:
        lines.append(tr("Aucun signalement."))
    lines += ["", tr("## Relations"), "", tr("La flèche va du mod qui déclare la relation vers l’identifiant ciblé."), ""]
    lines.extend(relation_line(item.key) for item in analysis.relations)
    if impact:
        lines += ["", tr("## Simulation de retrait · {0}", escape(mods[impact.selected].name)), ""]
        lines.append(tr("Mods de l’archive retirée virtuellement : ").rstrip() + " " + ", ".join(escape(mods[key].name) for key in impact.removed))
        for heading, effects in ((tr("Dépendants directs"), impact.direct), (tr("Dépendants indirects"), impact.indirect)):
            lines += ["", f"### {heading}", ""]
            for effect in effects:
                path = " → ".join(escape(mods[key].name) for key in effect.path)
                certainty = tr("Selon les métadonnées") if effect.certain else tr("Impact possible")
                lines.append(f"- {path} · {certainty}")
            if not effects:
                lines.append(tr("Aucun."))
        for heading, keys in (
            (tr("Nouvelles dépendances manquantes"), impact.newly_missing),
            (tr("Pertes obligatoires possibles"), impact.possible_missing),
            (tr("Relations facultatives touchées"), impact.optional),
            (tr("Incompatibilités déclarées levées"), impact.cleared),
        ):
            lines += ["", f"### {heading}", ""]
            lines.extend(relation_line(key) for key in keys)
            if not keys:
                lines.append(tr("Aucune."))
        lines += ["", tr("### Aucun impact identifié"), ""]
        lines.extend(f"- {escape(mods[key].name)} ({escape(mods[key].id)})" for key in impact.unaffected)
        if not impact.unaffected:
            lines.append(tr("Aucun."))
    return "\n".join(lines) + "\n"
