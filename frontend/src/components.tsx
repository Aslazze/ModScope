import { t } from './i18n'
import { ChevronDown, CircleAlert, FileArchive, FlaskConical, Package, Waypoints } from 'lucide-react'
import { Children, useState, type ReactNode } from 'react'
import { kinds, number, statusColor, statuses, type Analysis, type Mod, type Relation } from './types'

export function Badge({ children, color = 'neutral' }: { children: ReactNode; color?: string }) {
  return <span className={`badge ${color}`}>{children}</span>
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return <div className="empty"><div className="empty-icon"><Package size={24} /></div><h3>{title}</h3><p>{body}</p>{action}</div>
}

export function Paged({ children, step = 20 }: { children: ReactNode; step?: number }) {
  const [page, setPage] = useState(1)
  const entries = Children.toArray(children)
  return <>{entries.slice(0, page * step)}{entries.length > page * step &&
    <button className="button secondary more" onClick={() => setPage(page + 1)}>
      <ChevronDown size={15} /> {t("Voir davantage ({0})", number(entries.length - page * step))}
    </button>}</>
}

export function RelationRow({ relation, owner, onSelect, outcome }: {
  relation: Relation; owner?: Mod; onSelect?: (key: string) => void; outcome?: { label: string; color: string }
}) {
  return <details className="relation-row">
    <summary>
      <span className={`relation-mark ${relation.kind}`} /><span className="relation-name">
        {owner && <><strong>{owner.name}</strong><span className="muted"> → </span></>}<code>{relation.target}</code>
      </span>
      <Badge color={outcome?.color ?? statusColor[relation.status]}>{outcome?.label ?? statuses[relation.status]}</Badge>
      <ChevronDown className="chevron" size={15} />
    </summary>
    <div className="relation-explanation">
      <p><strong>{kinds[relation.kind]}</strong> · {outcome && <strong>{t("Avant le retrait.")} </strong>}{relation.explanation}</p>
      <p>{t("Versions déclarées")} <code>{relation.ranges.map(term => term || t("Toute version")).join(' OU ')}</code></p>
      <p>{relation.rule}</p>
      <p className="source"><FileArchive size={14} /> {relation.source}</p>
      {onSelect && relation.provider && <button className="text-button" onClick={() => onSelect(relation.provider!)}>{t("Voir le fournisseur")}</button>}
    </div>
  </details>
}

export function ModDetail({ mod, analysis, onSelect, onSimulate, running, onGraph }: {
  mod: Mod; analysis: Analysis; onSelect: (key: string) => void;
  onSimulate: (key: string) => void; running: boolean; onGraph?: () => void
}) {
  const outgoing = analysis.relations.filter(item => item.owner === mod.key)
  const incoming = analysis.relations.filter(item => item.provider === mod.key && item.owner !== mod.key)
  const issues = analysis.issues.filter(issue => issue.mods.includes(mod.key))
  const mods = new Map(analysis.mods.map(item => [item.key, item]))
  return <section className="panel mod-detail" aria-label={t("Mod sélectionné")}>
    <div className="detail-head">
      <div className="detail-glyph"><Package size={25} /></div>
      <div><Badge color={mod.loader === 'Fabric' ? 'purple' : 'blue'}>{mod.loader}</Badge>
        <h2>{mod.name}</h2><code>{mod.id}</code></div>
    </div>
    <dl className="properties">
      <div><dt>{t("Version")}</dt><dd>{mod.version || t("Inconnue")}</dd></div>
      <div><dt>{t("Environnement")}</dt><dd>{mod.side === 'both' ? t("Client et serveur") : mod.side === 'client' ? t("Client") : t("Serveur")}</dd></div>
      {mod.provides.length > 0 && <div><dt>{t("Alias fournis")}</dt><dd>{mod.provides.join(', ')}</dd></div>}
    </dl>
    <p className="source"><FileArchive size={14} /> {mod.source}</p>
    <button className="button primary wide" disabled={running} onClick={() => onSimulate(mod.key)}><FlaskConical size={17} /> {running ? t("Simulation en cours…") : t("Simuler la suppression")}</button>
    {onGraph && <button className="button secondary wide" onClick={onGraph}><Waypoints size={16} /> {t("Voir sur le graphe")}</button>}
    {issues.length > 0 && <section className="detail-section"><h3>{t("Signalements")}</h3>
      <Paged step={6}>{issues.map((issue, index) => <div className="inline-issue" key={index}>
        <CircleAlert size={16} /><div>{issue.message}<small>{issue.source}</small></div>
      </div>)}</Paged></section>}
    <section className="detail-section"><h3>{t("Relations déclarées")} <span>{outgoing.length}</span></h3>
      {outgoing.length ? <Paged key={mod.key} step={12}>{outgoing.map(relation => <RelationRow key={relation.key} relation={relation} onSelect={onSelect} />)}</Paged> : <p className="muted">{t("Aucune relation déclarée.")}</p>}</section>
    <section className="detail-section"><h3>{t("Relations reçues")} <span>{incoming.length}</span></h3>
      {incoming.length ? <Paged key={mod.key} step={12}>{incoming.map(relation => <RelationRow key={relation.key} relation={relation} owner={mods.get(relation.owner)} />)}</Paged> : <p className="muted">{t("Aucune relation résolue vers ce mod.")}</p>}</section>
  </section>
}
