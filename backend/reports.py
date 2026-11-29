import re

from .models import Analysis, Impact


def escape(value: str) -> str:
    value = " ".join(value.splitlines())
    return re.sub(r"([\\`*_{}\[\]()#+\-.!|<>~&])", r"\\\1", value)


def markdown(analysis: Analysis, impact: Impact | None) -> str:
    mods = {mod.key: mod for mod in analysis.mods}
    relations = {relation.key: relation for relation in analysis.relations}

    def relation_line(key: str) -> str:
        item = relations[key]
        return (
            f"- {escape(mods[item.owner].name)} → {escape(item.target)} · "
            f"{escape(' OU '.join(term or 'toute version' for term in item.ranges))} · "
            f"`{item.kind}` / `{item.status}`\n"
            f"  - {escape(item.explanation)} {escape(item.rule)}. Source — {escape(item.source)}"
        )

    lines = [
        "# MODSCOPE · Rapport local", "",
        f"- Profil : {analysis.profile.side}",
        f"- Archives : {analysis.files}",
        f"- Mods : {len(analysis.mods)}",
        f"- Relations déclarées : {len(analysis.relations)}",
        f"- Signalements : {len(analysis.issues)}", "",
        "Analyse statique des métadonnées importées. Le comportement en jeu reste à vérifier.", "",
        "## Inventaire", "",
    ]
    for field in ("minecraft", "java", "fabricloader", "forge"):
        version = getattr(analysis.profile, field)
        if version:
            lines.insert(3, f"- {field} : {escape(version)}")
    lines.extend(
        f"- **{escape(mod.name)}** ({escape(mod.id)}) · {escape(mod.version or 'Inconnue')} · {mod.loader}\n"
        f"  - Source — {escape(mod.source)}"
        for mod in analysis.mods
    )
    lines += ["", "## Signalements", ""]
    lines.extend(f"- **{item.level}** {escape(item.message)} · {escape(item.source)}" for item in analysis.issues)
    if not analysis.issues:
        lines.append("Aucun signalement.")
    lines += ["", "## Relations", "", "La flèche va du mod qui déclare la relation vers l’identifiant ciblé.", ""]
    lines.extend(relation_line(item.key) for item in analysis.relations)
    if impact:
        lines += ["", f"## Simulation de retrait · {escape(mods[impact.selected].name)}", ""]
        lines.append("Mods de l’archive retirée virtuellement : " + ", ".join(escape(mods[key].name) for key in impact.removed))
        for heading, effects in (("Dépendants directs", impact.direct), ("Dépendants indirects", impact.indirect)):
            lines += ["", f"### {heading}", ""]
            for effect in effects:
                path = " → ".join(escape(mods[key].name) for key in effect.path)
                lines.append(f"- {path} · {'Selon les métadonnées' if effect.certain else 'Impact possible'}")
            if not effects:
                lines.append("Aucun.")
        for heading, keys in (
            ("Nouvelles dépendances manquantes", impact.newly_missing),
            ("Pertes obligatoires possibles", impact.possible_missing),
            ("Relations facultatives touchées", impact.optional),
            ("Incompatibilités déclarées levées", impact.cleared),
        ):
            lines += ["", f"### {heading}", ""]
            lines.extend(relation_line(key) for key in keys)
            if not keys:
                lines.append("Aucune.")
        lines += ["", "### Aucun impact identifié", ""]
        lines.extend(f"- {escape(mods[key].name)} ({escape(mods[key].id)})" for key in impact.unaffected)
        if not impact.unaffected:
            lines.append("Aucun.")
    return "\n".join(lines) + "\n"
