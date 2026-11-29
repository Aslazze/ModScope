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
  { key: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, subtitle: 'Vue d’ensemble du modpack et de ses dépendances.' },
  { key: 'mods', label: 'Mods', icon: Package, subtitle: 'Recherchez un mod et consultez ses métadonnées.' },
  { key: 'graph', label: 'Graphe', icon: Waypoints, subtitle: 'Explorez les relations entre les mods de votre inventaire.' },
  { key: 'impact', label: 'Analyse d’impact', icon: FlaskConical, subtitle: 'Estimez les conséquences du retrait d’une archive JAR.' },
  { key: 'report', label: 'Rapport', icon: FileText, subtitle: 'Téléchargez l’inventaire, les sources et les résultats de simulation.' },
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
      <div className="import-kicker"><span /> MINECRAFT JAVA EDITION</div>
      <h2>{analysis ? 'Analyser un autre lot' : 'Importer un modpack'}</h2>
      <p>Sélectionnez votre dossier de mods ou déposez vos fichiers JAR ici. L’analyse se fait sur cette machine, en lecture seule.</p>
      <div className="button-row">
        <button className="button primary" onClick={() => folder.current?.click()} disabled={disabled}><FolderOpen size={18} /> Choisir un dossier</button>
        <button className="button secondary" onClick={() => files.current?.click()} disabled={disabled}><FileArchive size={17} /> Choisir des JAR</button>
      </div>
      <input aria-label="Dossier de mods" type="file" ref={element => {
        folder.current = element
        element?.setAttribute('webkitdirectory', '')
      }} multiple hidden onChange={event => onChange(event, true)} />
      <input aria-label="Fichiers JAR" ref={files} type="file" accept=".jar" multiple hidden onChange={event => onChange(event, false)} />
      {progress ? <div className="progress" role="status">
        <span>{progress.name ? `Lecture de ${progress.name} · ${progress.done + 1}/${progress.total}` : 'Construction du graphe…'}</span>
        <progress value={progress.done} max={progress.total} />
      </div> : <details className="profile-details">
        <summary><SlidersHorizontal size={15} /> Profil d’analyse <span>· {profile.side === 'client' ? 'Client' : 'Serveur dédié'}</span></summary>
        <div className="profile-grid">
          <label>Environnement<select value={profile.side} onChange={event => onProfile({ ...profile, side: event.target.value as Profile['side'] })}>
            <option value="client">Client</option><option value="server">Serveur dédié</option>
          </select></label>
          {([['minecraft', 'Minecraft'], ['java', 'Java'], ['fabricloader', 'Fabric Loader'], ['forge', 'Forge']] as const).map(([key, text]) =>
            <label key={key}>{text}<input maxLength={128} value={profile[key]} placeholder="Version facultative"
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
  const state = !analysis ? 'En attente d’un import' : !analysis.mods.length ? 'Aucun mod reconnu' :
    issues?.length ? 'Signalements à examiner' : uncertain ? 'Vérifications en attente' : 'Aucun problème signalé'
  const stats = [
    { label: 'Mods analysés', value: analysis?.mods.length, icon: Package, style: 'purple', desc: analysis ? `${number(analysis.files)} archives traitées` : 'Inventaire des mods' },
    { label: 'Dépendances', value: analysis?.relations.filter(item => item.kind !== 'incompatible').length, icon: GitBranch, style: 'blue', desc: 'Obligatoires et facultatives' },
    { label: 'Problèmes détectés', value: issues?.length, icon: CircleAlert, style: 'orange', desc: 'Avertissements et erreurs' },
    { label: 'Dépendances manquantes', value: missing, icon: Link2Off, style: 'red', desc: 'Déclarations obligatoires' },
  ]
  return <>
    {children}
    <div className="stats-grid">{stats.map(({ icon: Icon, ...stat }) => <article key={stat.label} className="panel stat">
      <div className="stat-header"><span>{stat.label}</span><div className={`stat-icon ${stat.style}`}><Icon size={19} /></div></div>
      <strong>{stat.value === undefined ? '—' : number(stat.value)}</strong><small>{stat.desc}</small>
    </article>)}</div>
    <div className="overview-grid">
      <section className="overview-main">
        <div className="section-heading"><h2>Réseau de dépendances</h2>
          <button className="text-button" onClick={() => onPage('graph')}>Ouvrir le graphe <ArrowRight size={16} /></button></div>
        <Graph analysis={analysis} selected={selected} onSelect={key => { onMod(key); onPage('graph') }} impact={impact} compact />
      </section>
      <section className="panel diagnostics">
        <div className="diagnostics-head"><ShieldCheck size={21} /><h2>État du modpack</h2></div>
        <Badge color={!analysis ? 'neutral' : issues?.length || uncertain || !analysis.mods.length ? 'orange' : 'green'}>{state}</Badge>
        <p>Le bilan repose sur les déclarations des archives importées.</p>
        {analysis && <p className="diagnostic-profile">Profil <strong>{analysis.profile.side === 'client' ? 'Client' : 'Serveur dédié'}</strong>{Boolean(uncertain) && <> · {number(uncertain!)} à vérifier</>}</p>}
        {!!analysis?.issues.length && <div className="issues-list">
          <Paged key={analysis.id} step={6}>{analysis.issues.map((issue, index) => <details className="issue" key={index}>
            <summary><Badge color={issue.level === 'error' ? 'red' : issue.level === 'warning' ? 'orange' : 'blue'}>
              {issue.level === 'error' ? 'Erreur' : issue.level === 'warning' ? 'Alerte' : 'Info'}
            </Badge><span>{issue.message}</span></summary>
            <p className="source">{issue.source}</p>
            {issue.mods[0] && <button className="text-button" onClick={() => { onMod(issue.mods[0]); onPage('mods') }}>Ouvrir le mod <ArrowRight size={14} /></button>}
          </details>)}</Paged>
        </div>}
      </section>
    </div>
  </>
}

function modStatus(analysis: Analysis, mod: Mod, signals: Set<string>, review: Set<string>) {
  if (mod.side !== 'both' && mod.side !== analysis.profile.side) return ['Hors profil', 'neutral']
  if (signals.has(mod.key)) return ['Signalement', 'orange']
  if (review.has(mod.key)) return ['À vérifier', 'yellow']
  return ['Analysé', 'green']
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
        <label className="search"><Search size={17} /><input placeholder="Rechercher un mod…" aria-label="Rechercher un mod" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <select aria-label="Filtrer par loader" value={loader} onChange={event => setLoader(event.target.value)}>
          <option value="">Tous les loaders</option><option>Fabric</option><option>Forge</option>
        </select>
        <select aria-label="Filtrer par statut" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">Tous les statuts</option><option>Analysé</option><option>Signalement</option><option>À vérifier</option><option>Hors profil</option>
        </select>
      </div>
      <div className="inventory-count">{number(rows.length)} sur {number(analysis.mods.length)} mods</div>
      {rows.length ? <div className="table-scroll"><table><thead><tr><th>Mod</th><th>Version</th><th>Loader</th><th>Statut</th></tr></thead>
        <tbody><PagedRows key={`${analysis.id}/${query}/${loader}/${status}`} rows={rows} render={mod => {
          const [label, color] = modStatus(analysis, mod, signals, review)
          return <tr key={mod.key} className={mod.key === selected?.key ? 'active' : ''}>
            <td><button className="mod-link" onClick={() => onSelect(mod.key)}><span className="inventory-icon"><Package size={17} /></span>
              <span><strong>{mod.name}</strong><small>{mod.id}</small></span></button></td>
            <td><code>{mod.version || 'Inconnue'}</code></td>
            <td><Badge color={mod.loader === 'Fabric' ? 'purple' : 'blue'}>{mod.loader}</Badge></td>
            <td><Badge color={color}>{label}</Badge></td>
          </tr>
        }} /></tbody></table></div> : <Empty title="Aucun résultat" body="Modifiez les filtres ou vérifiez les signalements d’import." />}
    </section>
    {selected ? <ModDetail mod={selected} analysis={analysis} onSelect={onSelect} onSimulate={onSimulate} running={running} onGraph={onGraph} />
      : <section className="panel"><Empty title="Sélectionnez un mod" body="Sa version, ses relations et leurs sources apparaîtront ici." /></section>}
  </div>
}

function PagedRows({ rows, render }: { rows: Mod[]; render: (mod: Mod) => ReactNode }) {
  const [limit, setLimit] = useState(50)
  return <>{rows.slice(0, limit).map(render)}
    {rows.length > limit && <tr><td colSpan={4}><button className="button secondary more" onClick={() => setLimit(limit + 50)}>
      Afficher les 50 suivants
    </button></td></tr>}</>
}

function ImpactScreen({ analysis, impact, onGraph, onMods }: {
  analysis: Analysis; impact: Impact; onGraph: () => void; onMods: () => void
}) {
  const mods = new Map(analysis.mods.map(mod => [mod.key, mod]))
  const relations = new Map(analysis.relations.map(relation => [relation.key, relation]))
  const selected = mods.get(impact.selected)
  const blocks = [
    { title: 'Nouvelles dépendances manquantes', keys: impact.newly_missing, color: 'red', label: 'Devient manquante' },
    { title: 'Pertes obligatoires possibles', keys: impact.possible_missing, color: 'yellow', label: 'Perte possible' },
    { title: 'Relations facultatives touchées', keys: impact.optional, color: 'blue', label: 'Facultatif · Perte possible' },
    { title: 'Incompatibilités déclarées levées', keys: impact.cleared, color: 'green', label: 'Déclaration levée' },
  ]
  function effects(title: string, entries: Effect[], color: string) {
    return <section className="panel impact-card"><h2>{title} <Badge color={color}>{number(entries.length)}</Badge></h2>
      {entries.length ? <Paged step={12}>{entries.map(effect => {
        const relation = relations.get(effect.cause)!
        return <article className="effect" key={effect.mod}>
          <div><strong>{mods.get(effect.mod)?.name}</strong><Badge color={effect.certain ? color : 'yellow'}>{effect.certain ? 'Selon les métadonnées' : 'Impact possible'}</Badge></div>
          <p>{effect.path.map(key => mods.get(key)?.name).join(' → ')}</p>
          <RelationRow relation={relation} outcome={{ label: effect.certain ? 'Devient manquante' : 'Perte possible', color: effect.certain ? 'red' : 'yellow' }} />
        </article>
      })}</Paged> : <p className="muted">Aucun dépendant identifié.</p>}
    </section>
  }
  return <>
    <section className="panel impact-banner">
      <div className="detail-glyph"><FlaskConical size={24} /></div><div><div className="muted">Retrait virtuel</div><h2>{selected?.name}</h2>
        <p>{impact.removed.length === 1 ? 'Un mod dans l’archive sélectionnée.' : `Même archive : ${impact.removed.map(key => mods.get(key)?.name).join(', ')}.`}</p></div>
      <div className="button-row"><button className="button secondary" onClick={onMods}><Package size={17} /> Choisir un autre mod</button>
        <button className="button primary" onClick={onGraph}><Waypoints size={17} /> Voir sur le graphe</button></div>
    </section>
    <p className="simulation-note">La cascade suppose qu’un mod privé d’une dépendance obligatoire peut devenir indisponible à son tour.</p>
    <div className="impact-grid">
      {effects('Dépendants directs', impact.direct, 'orange')}
      {effects('Dépendants indirects', impact.indirect, 'purple')}
      {blocks.map(block => <section className="panel impact-card" key={block.title}><h2>{block.title} <Badge color={block.color}>{number(block.keys.length)}</Badge></h2>
        {block.keys.length ? <Paged key={impact.selected} step={12}>{block.keys.map(key => {
          const relation = relations.get(key)!
          return <RelationRow key={key} relation={relation} owner={mods.get(relation.owner)} outcome={block} />
        })}</Paged> : <p className="muted">Aucune relation identifiée.</p>}
      </section>)}
    </div>
    <section className="panel impact-card"><h2>Aucun impact identifié <Badge color="green">{number(impact.unaffected.length)}</Badge></h2>
      <div className="unaffected"><Paged key={impact.selected} step={36}>{impact.unaffected.map(key => <Badge key={key}>{mods.get(key)?.name}</Badge>)}</Paged></div>
      {!impact.unaffected.length && <p className="muted">Aucun mod dans cette section.</p>}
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
    if (!files.length) { setError('Aucun fichier JAR trouvé. Vérifiez le dossier sélectionné.'); return }
    setProgress({ done: 0, total: files.length, name: files[0].name })
    try {
      const result = await importMods(files, profile, (done, total, name) => setProgress({ done, total, name }))
      setAnalysis(result)
      setSelected('')
      setImpact(null)
      setNotice(`Analyse terminée · ${number(result.mods.length)} mods reconnus.`)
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
      setNotice(`Rapport ${format === 'md' ? 'Markdown' : 'JSON'} téléchargé.`)
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  const noImport = <section className="panel"><Empty title="Importez un modpack" body="Les données de cet écran sont produites à partir des archives que vous sélectionnez."
    action={<button className="button primary" onClick={() => navigate('dashboard')}><FolderOpen size={17} /> Aller à l’import</button>} /></section>
  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('dashboard')} aria-label="MODSCOPE, tableau de bord">
        <img src="/favicon.svg" alt="" /><span><strong>MOD<span>SCOPE</span></strong><small>Modpack Explorer</small></span>
      </button>
      <div className="nav-label">EXPLORATEUR</div>
      <nav aria-label="Navigation principale">{pages.map(({ key, icon: Icon, label }) =>
        <button key={key} onClick={() => navigate(key)} className={page === key ? 'nav-item current' : 'nav-item'} aria-current={page === key ? 'page' : undefined}>
          <Icon size={19} /><span>{label}</span>
        </button>)}</nav>
      <div className="sidebar-foot"><ShieldCheck size={19} /><div><strong>Analyse locale</strong><small>Lecture seule</small></div><span>v0.1</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><Box size={17} /><span>MODSCOPE</span><span className="slash">/</span><strong>{view.label}</strong></div>
        <span className="local-label"><i /> Localhost</span></header>
      <main>
        <div className="page-heading"><div><h1>{view.label}</h1><p>{view.subtitle}</p></div>
          {page !== 'dashboard' && page !== 'report' && analysis && <button className="button secondary" onClick={() => navigate('report')}><ArrowDownToLine size={17} /> Exporter</button>}</div>
        {error && <div className="message error" role="alert"><AlertTriangle size={17} /> {error}<button aria-label="Fermer l’erreur" onClick={() => setError('')}><X size={16} /></button></div>}
        {notice && <div className="message success" role="status"><Check size={17} /> {notice}<button aria-label="Fermer la notification" onClick={() => setNotice('')}><X size={16} /></button></div>}
        {page === 'dashboard' && <Dashboard analysis={analysis} impact={impact} selected={selected} onPage={navigate} onMod={setSelected}>
          <ImportPanel analysis={analysis} progress={progress} profile={profile} onProfile={setProfile} onImport={load} disabled={!!progress || running} />
        </Dashboard>}
        {page === 'mods' && (analysis ? <Mods analysis={analysis} selected={mod} onSelect={setSelected}
          onSimulate={run} running={running || !!progress} onGraph={() => navigate('graph')} /> : noImport)}
        {page === 'graph' && (analysis ? <div className="work-grid graph-work">
          <Graph analysis={analysis} selected={selected} onSelect={setSelected} impact={impact} />
          {mod ? <ModDetail mod={mod} analysis={analysis} onSelect={setSelected} onSimulate={run} running={running || !!progress} />
            : <section className="panel"><Empty title="Explorer un mod" body="Sélectionnez un nœud pour consulter les relations ou simuler le retrait de son archive." /></section>}
        </div> : noImport)}
        {page === 'impact' && (analysis && impact ? <ImpactScreen analysis={analysis} impact={impact} onGraph={() => navigate('graph')} onMods={() => navigate('mods')} />
          : analysis ? <section className="panel"><Empty title="Aucune simulation lancée" body="Sélectionnez un mod pour simuler le retrait de son archive."
            action={<button className="button primary" onClick={() => navigate('mods')}><Package size={17} /> Choisir un mod</button>} /></section> : noImport)}
        {page === 'report' && (analysis ? <>
          {impact && <label className="panel report-option"><input type="checkbox" checked={includeImpact} onChange={event => setIncludeImpact(event.target.checked)} /> Inclure la dernière simulation</label>}
          <div className="impact-grid">
            <section className="panel export-card"><div className="detail-glyph"><FileCode2 size={26} /></div><h2>JSON</h2>
              <p>Données structurées pour vos outils et vos prochaines analyses.</p>
              <button className="button primary" disabled={downloading} onClick={() => download('json')}><ArrowDownToLine size={17} /> Télécharger le JSON</button></section>
            <section className="panel export-card"><div className="detail-glyph"><FileText size={26} /></div><h2>Markdown</h2>
              <p>Rapport lisible comprenant les signalements et leurs sources.</p>
              <button className="button primary" disabled={downloading} onClick={() => download('md')}><ArrowDownToLine size={17} /> Télécharger le Markdown</button></section>
          </div>
        </> : noImport)}
      </main>
    </div>
  </div>
}
