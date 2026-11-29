import { t } from './i18n'
import {
  AlertTriangle, ArrowDownToLine, ArrowRight, Box, Check, CircleAlert, FileArchive, FileCode2,
  FileText, FlaskConical, FolderOpen, GitBranch, LayoutDashboard, Link2Off, Package,
  Search, ShieldCheck, SlidersHorizontal, Waypoints, X,
} from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { exportReport, importMods, simulate } from './api'
import { Badge, Empty, ModDetail, Paged, RelationRow } from './components'
import { Graph } from './Graph'
import { defaultProfile, number, type Analysis, type Effect, type Impact, type Mod, type Profile } from './types'

const pages = [
  { key: 'dashboard', label: t("Tableau de bord"), icon: LayoutDashboard, subtitle: t("Vue d’ensemble du modpack et de ses dépendances.") },
  { key: 'mods', label: t("Mods"), icon: Package, subtitle: t("Recherchez un mod et consultez ses métadonnées.") },
  { key: 'graph', label: t("Graphe"), icon: Waypoints, subtitle: t("Explorez les relations entre les mods de votre inventaire.") },
  { key: 'impact', label: t("Analyse d’impact"), icon: FlaskConical, subtitle: t("Estimez les conséquences du retrait d’une archive JAR.") },
  { key: 'report', label: t("Rapport"), icon: FileText, subtitle: t("Téléchargez l’inventaire, les sources et les résultats de simulation.") },
] as const
type Page = typeof pages[number]['key']
type Progress = { done: number; total: number; name: string }

function ArchitectureMark() {
  return <div className="hero-art" aria-hidden="true">
    <div className="art-grid" /><div className="art-disc disc-outer" /><div className="art-disc disc-inner" />
    <div className="art-stub art-top"><GitBranch size={23} /></div>
    <div className="art-stub art-bottom"><Link2Off size={22} /></div>
    <div className="art-stub art-right"><Package size={23} /></div>
    <div className="art-main"><Box size={65} strokeWidth={1.35} /></div>
  </div>
}

function ImportPanel({ analysis, progress, profile, onProfile, onImport, disabled }: {
  analysis: Analysis | null; progress: Progress | null; profile: Profile;
  onProfile: (profile: Profile) => void; onImport: (files: File[]) => void; disabled: boolean
}) {
  const folder = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const onChange = (event: ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
    const selected = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (selected.length) onImport(isFolder ? selected.filter(file => file.name.toLowerCase().endsWith('.jar')) : selected)
  }
  return <section className={`panel import-panel ${dragging ? 'dragging' : ''}`}
    onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
    onDrop={event => {
      event.preventDefault()
      setDragging(false)
      if (!disabled) onImport(Array.from(event.dataTransfer.files))
    }}>
    <ArchitectureMark />
    <div className="import-copy">
      <div className="import-kicker"><span /> {t("MINECRAFT JAVA EDITION")}</div>
      <h2>{analysis ? t("Analyser un autre lot") : t("Importer un modpack")}</h2>
      <p>{t("Sélectionnez votre dossier de mods ou déposez vos fichiers JAR ici. L’analyse se fait sur cette machine, en lecture seule.")}</p>
      <div className="button-row">
        <button className="button primary" onClick={() => folder.current?.click()} disabled={disabled}><FolderOpen size={18} /> {t("Choisir un dossier")}</button>
        <button className="button secondary" onClick={() => files.current?.click()} disabled={disabled}><FileArchive size={17} /> {t("Choisir des JAR")}</button>
      </div>
      <input aria-label={t("Dossier de mods")} type="file" ref={element => {
        folder.current = element
        element?.setAttribute('webkitdirectory', '')
      }} multiple hidden onChange={event => onChange(event, true)} />
      <input aria-label={t("Fichiers JAR")} ref={files} type="file" accept=".jar" multiple hidden onChange={event => onChange(event, false)} />
      {progress ? <div className="progress" role="status">
        <span>{progress.name ? t("Lecture de {0} · {1}/{2}", progress.name, progress.done + 1, progress.total) : t("Construction du graphe…")}</span>
        <progress value={progress.done} max={progress.total} />
      </div> : <details className="profile-details">
        <summary><SlidersHorizontal size={15} /> {t("Profil d’analyse")} <span>· {profile.side === 'client' ? t("Client") : t("Serveur dédié")}</span></summary>
        <div className="profile-grid">
          <label>{t("Environnement")}<select value={profile.side} onChange={event => onProfile({ ...profile, side: event.target.value as Profile['side'] })}>
            <option value="client">{t("Client")}</option><option value="server">{t("Serveur dédié")}</option>
          </select></label>
          {([['minecraft', 'Minecraft'], ['java', 'Java'], ['fabricloader', 'Fabric Loader'], ['forge', 'Forge']] as const).map(([key, text]) =>
            <label key={key}>{text}<input maxLength={128} value={profile[key]} placeholder={t("Version facultative")}
              onChange={event => onProfile({ ...profile, [key]: event.target.value })} /></label>)}
        </div>
      </details>}
    </div>
  </section>
}

function Dashboard({ analysis, children, onPage, onMod, selected, impact }: {
  analysis: Analysis | null; children: ReactNode; onPage: (page: Page) => void; onMod: (key: string) => void; selected: string; impact: Impact | null
}) {
  const missing = analysis?.relations.filter(item => item.status === 'missing').length
  const issues = analysis?.issues.filter(issue => issue.level !== 'info')
  const uncertain = analysis?.relations.filter(item => ['unverified', 'ambiguous', 'external'].includes(item.status)).length
  const state = !analysis ? t("En attente d’un import") : !analysis.mods.length ? t("Aucun mod reconnu") :
    issues?.length ? t("Signalements à examiner") : uncertain ? t("Vérifications en attente") : t("Aucun problème signalé")
  const stats = [
    { label: t("Mods analysés"), value: analysis?.mods.length, icon: Package, style: 'purple', desc: analysis ? t("{0} archives traitées", number(analysis.files)) : t("Inventaire des mods") },
    { label: t("Dépendances"), value: analysis?.relations.filter(item => item.kind !== 'incompatible').length, icon: GitBranch, style: 'blue', desc: t("Obligatoires et facultatives") },
    { label: t("Problèmes détectés"), value: issues?.length, icon: CircleAlert, style: 'orange', desc: t("Avertissements et erreurs") },
    { label: t("Dépendances manquantes"), value: missing, icon: Link2Off, style: 'red', desc: t("Déclarations obligatoires") },
  ]
  return <>
    {children}
    <div className="stats-grid">{stats.map(({ icon: Icon, ...stat }) => <article key={stat.label} className="panel stat">
      <div className="stat-header"><span>{stat.label}</span><div className={`stat-icon ${stat.style}`}><Icon size={19} /></div></div>
      <strong>{stat.value === undefined ? '—' : number(stat.value)}</strong><small>{stat.desc}</small>
    </article>)}</div>
    <div className="overview-grid">
      <section className="overview-main">
        <div className="section-heading"><h2>{t("Réseau de dépendances")}</h2>
          <button className="text-button" onClick={() => onPage('graph')}>{t("Ouvrir le graphe")} <ArrowRight size={16} /></button></div>
        <Graph analysis={analysis} selected={selected} onSelect={key => { onMod(key); onPage('graph') }} impact={impact} compact />
      </section>
      <section className="panel diagnostics">
        <div className="diagnostics-head"><ShieldCheck size={21} /><h2>{t("État du modpack")}</h2></div>
        <Badge color={!analysis ? 'neutral' : issues?.length || uncertain || !analysis.mods.length ? 'orange' : 'green'}>{state}</Badge>
        <p>{t("Le bilan repose sur les déclarations des archives importées.")}</p>
        {analysis && <p className="diagnostic-profile">{t("Profil")} <strong>{analysis.profile.side === 'client' ? t("Client") : t("Serveur dédié")}</strong>{Boolean(uncertain) && <> · {number(uncertain!)} {t("à vérifier")}</>}</p>}
        {!!analysis?.issues.length && <div className="issues-list">
          <Paged key={analysis.id} step={6}>{analysis.issues.map((issue, index) => <details className="issue" key={index}>
            <summary><Badge color={issue.level === 'error' ? 'red' : issue.level === 'warning' ? 'orange' : 'blue'}>
              {issue.level === 'error' ? t("Erreur") : issue.level === 'warning' ? t("Alerte") : t("Info")}
            </Badge><span>{issue.message}</span></summary>
            <p className="source">{issue.source}</p>
            {issue.mods[0] && <button className="text-button" onClick={() => { onMod(issue.mods[0]); onPage('mods') }}>{t("Ouvrir le mod")} <ArrowRight size={14} /></button>}
          </details>)}</Paged>
        </div>}
      </section>
    </div>
  </>
}

function modStatus(analysis: Analysis, mod: Mod, signals: Set<string>, review: Set<string>) {
  if (mod.side !== 'both' && mod.side !== analysis.profile.side) return [t("Hors profil"), 'neutral']
  if (signals.has(mod.key)) return [t("Signalement"), 'orange']
  if (review.has(mod.key)) return [t("À vérifier"), 'yellow']
  return [t("Analysé"), 'green']
}

function Mods({ analysis, selected, onSelect, onSimulate, running, onGraph }: {
  analysis: Analysis; selected?: Mod; onSelect: (key: string) => void;
  onSimulate: (key: string) => void; running: boolean; onGraph: () => void
}) {
  const [search, setSearch] = useState('')
  const [loader, setLoader] = useState('')
  const [status, setStatus] = useState('')
  const signals = useMemo(() => new Set(analysis.issues.filter(issue => issue.level !== 'info').flatMap(issue => issue.mods)), [analysis])
  const review = useMemo(() => new Set(analysis.relations.filter(item => ['unverified', 'ambiguous', 'external'].includes(item.status)).map(item => item.owner)), [analysis])
  const query = search.trim().toLowerCase()
  const rows = analysis.mods.filter(mod => (!loader || mod.loader === loader)
    && (!status || modStatus(analysis, mod, signals, review)[0] === status)
    && `${mod.name} ${mod.id} ${mod.version} ${mod.provides.join(' ')}`.toLowerCase().includes(query))
  return <div className="work-grid">
    <section className="panel inventory">
      <div className="inventory-filters">
        <label className="search"><Search size={17} /><input placeholder={t("Rechercher un mod…")} aria-label={t("Rechercher un mod")} value={search} onChange={event => setSearch(event.target.value)} /></label>
        <select aria-label={t("Filtrer par loader")} value={loader} onChange={event => setLoader(event.target.value)}>
          <option value="">{t("Tous les loaders")}</option><option>Fabric</option><option>Forge</option>
        </select>
        <select aria-label={t("Filtrer par statut")} value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">{t("Tous les statuts")}</option><option>{t("Analysé")}</option><option>{t("Signalement")}</option><option>{t("À vérifier")}</option><option>{t("Hors profil")}</option>
        </select>
      </div>
      <div className="inventory-count">{t("{0} sur {1} mods", number(rows.length), number(analysis.mods.length))}</div>
      {rows.length ? <div className="table-scroll"><table><thead><tr><th>{t("Mod")}</th><th>{t("Version")}</th><th>{t("Loader")}</th><th>{t("Statut")}</th></tr></thead>
        <tbody><PagedRows key={`${analysis.id}/${query}/${loader}/${status}`} rows={rows} render={mod => {
          const [label, color] = modStatus(analysis, mod, signals, review)
          return <tr key={mod.key} className={mod.key === selected?.key ? 'active' : ''}>
            <td><button className="mod-link" onClick={() => onSelect(mod.key)}><span className="inventory-icon"><Package size={17} /></span>
              <span><strong>{mod.name}</strong><small>{mod.id}</small></span></button></td>
            <td><code>{mod.version || t("Inconnue")}</code></td>
            <td><Badge color={mod.loader === 'Fabric' ? 'purple' : 'blue'}>{mod.loader}</Badge></td>
            <td><Badge color={color}>{label}</Badge></td>
          </tr>
        }} /></tbody></table></div> : <Empty title={t("Aucun résultat")} body={t("Modifiez les filtres ou vérifiez les signalements d’import.")} />}
    </section>
    {selected ? <ModDetail mod={selected} analysis={analysis} onSelect={onSelect} onSimulate={onSimulate} running={running} onGraph={onGraph} />
      : <section className="panel"><Empty title={t("Sélectionnez un mod")} body={t("Sa version, ses relations et leurs sources apparaîtront ici.")} /></section>}
  </div>
}

function PagedRows({ rows, render }: { rows: Mod[]; render: (mod: Mod) => ReactNode }) {
  const [limit, setLimit] = useState(50)
  return <>{rows.slice(0, limit).map(render)}
    {rows.length > limit && <tr><td colSpan={4}><button className="button secondary more" onClick={() => setLimit(limit + 50)}>
      {t("Afficher les 50 suivants")}
    </button></td></tr>}</>
}

function ImpactScreen({ analysis, impact, onGraph, onMods }: {
  analysis: Analysis; impact: Impact; onGraph: () => void; onMods: () => void
}) {
  const mods = new Map(analysis.mods.map(mod => [mod.key, mod]))
  const relations = new Map(analysis.relations.map(relation => [relation.key, relation]))
  const selected = mods.get(impact.selected)
  const blocks = [
    { title: t("Nouvelles dépendances manquantes"), keys: impact.newly_missing, color: 'red', label: t("Devient manquante") },
    { title: t("Pertes obligatoires possibles"), keys: impact.possible_missing, color: 'yellow', label: t("Perte possible") },
    { title: t("Relations facultatives touchées"), keys: impact.optional, color: 'blue', label: t("Facultatif · Perte possible") },
    { title: t("Incompatibilités déclarées levées"), keys: impact.cleared, color: 'green', label: t("Déclaration levée") },
  ]
  function effects(title: string, entries: Effect[], color: string) {
    return <section className="panel impact-card"><h2>{title} <Badge color={color}>{number(entries.length)}</Badge></h2>
      {entries.length ? <Paged step={12}>{entries.map(effect => {
        const relation = relations.get(effect.cause)!
        return <article className="effect" key={effect.mod}>
          <div><strong>{mods.get(effect.mod)?.name}</strong><Badge color={effect.certain ? color : 'yellow'}>{effect.certain ? t("Selon les métadonnées") : t("Impact possible")}</Badge></div>
          <p>{effect.path.map(key => mods.get(key)?.name).join(' → ')}</p>
          <RelationRow relation={relation} outcome={{ label: effect.certain ? t("Devient manquante") : t("Perte possible"), color: effect.certain ? 'red' : 'yellow' }} />
        </article>
      })}</Paged> : <p className="muted">{t("Aucun dépendant identifié.")}</p>}
    </section>
  }
  return <>
    <section className="panel impact-banner">
      <div className="detail-glyph"><FlaskConical size={24} /></div><div><div className="muted">{t("Retrait virtuel")}</div><h2>{selected?.name}</h2>
        <p>{impact.removed.length === 1 ? t("Un mod dans l’archive sélectionnée.") : t("Même archive : {0}.", impact.removed.map(key => mods.get(key)?.name).join(', '))}</p></div>
      <div className="button-row"><button className="button secondary" onClick={onMods}><Package size={17} /> {t("Choisir un autre mod")}</button>
        <button className="button primary" onClick={onGraph}><Waypoints size={17} /> {t("Voir sur le graphe")}</button></div>
    </section>
    <p className="simulation-note">{t("La cascade suppose qu’un mod privé d’une dépendance obligatoire peut devenir indisponible à son tour.")}</p>
    <div className="impact-grid">
      {effects(t("Dépendants directs"), impact.direct, 'orange')}
      {effects(t("Dépendants indirects"), impact.indirect, 'purple')}
      {blocks.map(block => <section className="panel impact-card" key={block.title}><h2>{block.title} <Badge color={block.color}>{number(block.keys.length)}</Badge></h2>
        {block.keys.length ? <Paged key={impact.selected} step={12}>{block.keys.map(key => {
          const relation = relations.get(key)!
          return <RelationRow key={key} relation={relation} owner={mods.get(relation.owner)} outcome={block} />
        })}</Paged> : <p className="muted">{t("Aucune relation identifiée.")}</p>}
      </section>)}
    </div>
    <section className="panel impact-card"><h2>{t("Aucun impact identifié")} <Badge color="green">{number(impact.unaffected.length)}</Badge></h2>
      <div className="unaffected"><Paged key={impact.selected} step={36}>{impact.unaffected.map(key => <Badge key={key}>{mods.get(key)?.name}</Badge>)}</Paged></div>
      {!impact.unaffected.length && <p className="muted">{t("Aucun mod dans cette section.")}</p>}
    </section>
  </>
}

export function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [profile, setProfile] = useState(defaultProfile)
  const [selected, setSelected] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [running, setRunning] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [impact, setImpact] = useState<Impact | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [includeImpact, setIncludeImpact] = useState(true)
  const mod = analysis?.mods.find(item => item.key === selected)
  const view = pages.find(item => item.key === page)!
  const navigate = (next: Page) => { setPage(next); window.scrollTo(0, 0) }
  const reportImpact = includeImpact ? impact : null

  async function load(files: File[]) {
    if (progress || running) return
    setError('')
    setNotice('')
    if (!files.length) { setError(t("Aucun fichier JAR trouvé. Vérifiez le dossier sélectionné.")); return }
    setProgress({ done: 0, total: files.length, name: files[0].name })
    try {
      const result = await importMods(files, profile, (done, total, name) => setProgress({ done, total, name }))
      setAnalysis(result)
      setSelected('')
      setImpact(null)
      setNotice(t("Analyse terminée · {0} mods reconnus.", number(result.mods.length)))
      navigate('dashboard')
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setProgress(null)
    }
  }

  async function run(key: string) {
    if (!analysis || running || progress) return
    setError('')
    setNotice('')
    setRunning(true)
    try {
      setImpact(await simulate(analysis, key))
      navigate('impact')
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setRunning(false)
    }
  }

  async function download(format: 'json' | 'md') {
    if (!analysis || downloading) return
    setDownloading(true)
    setError('')
    try {
      await exportReport(analysis, format, reportImpact)
      setNotice(t("Rapport {0} téléchargé.", format === 'md' ? 'Markdown' : 'JSON'))
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  const noImport = <section className="panel"><Empty title={t("Importez un modpack")} body={t("Les données de cet écran sont produites à partir des archives que vous sélectionnez.")}
    action={<button className="button primary" onClick={() => navigate('dashboard')}><FolderOpen size={17} /> {t("Aller à l’import")}</button>} /></section>
  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('dashboard')} aria-label={t("MODSCOPE, tableau de bord")}>
        <img src="/favicon.svg" alt="" /><span><strong>MOD<span>SCOPE</span></strong><small>{t("Modpack Explorer")}</small></span>
      </button>
      <div className="nav-label">{t("EXPLORATEUR")}</div>
      <nav aria-label={t("Navigation principale")}>{pages.map(({ key, icon: Icon, label }) =>
        <button key={key} onClick={() => navigate(key)} className={page === key ? 'nav-item current' : 'nav-item'} aria-current={page === key ? 'page' : undefined}>
          <Icon size={19} /><span>{label}</span>
        </button>)}</nav>
      <div className="sidebar-foot"><ShieldCheck size={19} /><div><strong>{t("Analyse locale")}</strong><small>{t("Lecture seule")}</small></div><span>v0.1</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><Box size={17} /><span>MODSCOPE</span><span className="slash">/</span><strong>{view.label}</strong></div>
        <span className="local-label"><i /> Localhost</span></header>
      <main>
        <div className="page-heading"><div><h1>{view.label}</h1><p>{view.subtitle}</p></div>
          {page !== 'dashboard' && page !== 'report' && analysis && <button className="button secondary" onClick={() => navigate('report')}><ArrowDownToLine size={17} /> {t("Exporter")}</button>}</div>
        {error && <div className="message error" role="alert"><AlertTriangle size={17} /> {error}<button aria-label={t("Fermer l’erreur")} onClick={() => setError('')}><X size={16} /></button></div>}
        {notice && <div className="message success" role="status"><Check size={17} /> {notice}<button aria-label={t("Fermer la notification")} onClick={() => setNotice('')}><X size={16} /></button></div>}
        {page === 'dashboard' && <Dashboard analysis={analysis} impact={impact} selected={selected} onPage={navigate} onMod={setSelected}>
          <ImportPanel analysis={analysis} progress={progress} profile={profile} onProfile={setProfile} onImport={load} disabled={!!progress || running} />
        </Dashboard>}
        {page === 'mods' && (analysis ? <Mods analysis={analysis} selected={mod} onSelect={setSelected}
          onSimulate={run} running={running || !!progress} onGraph={() => navigate('graph')} /> : noImport)}
        {page === 'graph' && (analysis ? <div className="work-grid graph-work">
          <Graph analysis={analysis} selected={selected} onSelect={setSelected} impact={impact} />
          {mod ? <ModDetail mod={mod} analysis={analysis} onSelect={setSelected} onSimulate={run} running={running || !!progress} />
            : <section className="panel"><Empty title={t("Explorer un mod")} body={t("Sélectionnez un nœud pour consulter les relations ou simuler le retrait de son archive.")} /></section>}
        </div> : noImport)}
        {page === 'impact' && (analysis && impact ? <ImpactScreen analysis={analysis} impact={impact} onGraph={() => navigate('graph')} onMods={() => navigate('mods')} />
          : analysis ? <section className="panel"><Empty title={t("Aucune simulation lancée")} body={t("Sélectionnez un mod pour simuler le retrait de son archive.")}
            action={<button className="button primary" onClick={() => navigate('mods')}><Package size={17} /> {t("Choisir un mod")}</button>} /></section> : noImport)}
        {page === 'report' && (analysis ? <>
          {impact && <label className="panel report-option"><input type="checkbox" checked={includeImpact} onChange={event => setIncludeImpact(event.target.checked)} /> {t("Inclure la dernière simulation")}</label>}
          <div className="impact-grid">
            <section className="panel export-card"><div className="detail-glyph"><FileCode2 size={26} /></div><h2>JSON</h2>
              <p>{t("Données structurées pour vos outils et vos prochaines analyses.")}</p>
              <button className="button primary" disabled={downloading} onClick={() => download('json')}><ArrowDownToLine size={17} /> {t("Télécharger le JSON")}</button></section>
            <section className="panel export-card"><div className="detail-glyph"><FileText size={26} /></div><h2>Markdown</h2>
              <p>{t("Rapport lisible comprenant les signalements et leurs sources.")}</p>
              <button className="button primary" disabled={downloading} onClick={() => download('md')}><ArrowDownToLine size={17} /> {t("Télécharger le Markdown")}</button></section>
          </div>
        </> : noImport)}
      </main>
    </div>
  </div>
}
