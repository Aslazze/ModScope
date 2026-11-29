import { t } from './i18n'
import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, MarkerType, Position, ReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { Crosshair, Package, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Empty } from './components'
import { kinds, number, statuses, type Analysis, type Impact, type Kind, type Relation } from './types'

const colors: Record<Kind, string> = { required: '#aa8afc', optional: '#6cbded', incompatible: '#fb8e90' }
const nodeWidth = 202
const nodeHeight = 64
type GraphNode = Node<{ title: string; subtitle: string; state: string; ghost: boolean }, 'mod'>
type GraphEdge = Edge<{ bend: number }, 'relation'>
const directions: Record<Position, [number, number]> = {
  [Position.Left]: [-1, 0], [Position.Right]: [1, 0],
  [Position.Top]: [0, -1], [Position.Bottom]: [0, 1],
}
const ports = [Position.Left, Position.Right, Position.Top, Position.Bottom]

function Tile({ data, selected }: NodeProps<GraphNode>) {
  return <div className={`graph-node ${data.state} ${selected ? 'selected' : ''}`} style={{ width: nodeWidth }}>
    <span className="node-icon">{data.ghost ? <TriangleAlert size={19} /> : <Package size={19} />}</span>
    <div className="node-copy"><strong title={data.title}>{data.title}</strong><small>{data.subtitle}</small></div>
    {ports.map(port => <Handle key={`in-${port}`} id={`in-${port}`} type="target" position={port} isConnectable={false} />)}
    {ports.map(port => <Handle key={`out-${port}`} id={`out-${port}`} type="source" position={port} isConnectable={false} />)}
  </div>
}
const nodeTypes = { mod: Tile }

function LinkEdge(props: EdgeProps<GraphEdge>) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data } = props
  const bend = data?.bend ?? 0
  const [sx, sy] = directions[sourcePosition]
  const [tx, ty] = directions[targetPosition]
  const distance = Math.min(110, Math.max(20, Math.hypot(targetX - sourceX, targetY - sourceY) * 0.32))
  const path = source === target
    ? `M ${sourceX},${sourceY} C ${sourceX + 70 + bend},${sourceY - 70} ${targetX + 50 + bend},${targetY - 85} ${targetX},${targetY}`
    : `M ${sourceX},${sourceY} C ${sourceX + sx * distance + Math.abs(sy) * bend},${sourceY + sy * distance + Math.abs(sx) * bend} ${targetX + tx * distance + Math.abs(ty) * bend},${targetY + ty * distance + Math.abs(tx) * bend} ${targetX},${targetY}`
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />
}

const edgeTypes = { relation: LinkEdge }

function layout(nodes: GraphNode[], edges: Edge[]) {
  const neighbors = new Map(nodes.map(node => [node.id, new Set<string>()]))
  for (const edge of edges) {
    neighbors.get(edge.source)?.add(edge.target)
    neighbors.get(edge.target)?.add(edge.source)
  }
  const ordered = [...nodes].sort((a, b) => neighbors.get(b.id)!.size - neighbors.get(a.id)!.size
    || a.data.title.localeCompare(b.data.title))
  const placed = new Set<string>()
  const positions = new Map<string, { x: number; y: number }>()
  let xOffset = 0
  let yOffset = 0
  let bandHeight = 0
  const maxWidth = Math.max(900, Math.min(2700, Math.sqrt(nodes.length) * 290))
  for (const root of ordered) {
    if (placed.has(root.id)) continue
    const component = [root.id]
    placed.add(root.id)
    for (const key of component) {
      for (const neighbor of neighbors.get(key)!) {
        if (!placed.has(neighbor)) {
          placed.add(neighbor)
          component.push(neighbor)
        }
      }
    }
    const columns = Math.min(8, Math.ceil(Math.sqrt(component.length * 0.85)))
    const width = columns * 285
    const height = Math.ceil(component.length / columns) * 116
    if (xOffset && xOffset + width > maxWidth) {
      xOffset = 0
      yOffset += bandHeight + 40
      bandHeight = 0
    }
    component.forEach((key, index) => positions.set(key, {
      x: xOffset + (index % columns) * 285,
      y: yOffset + Math.floor(index / columns) * 116,
    }))
    xOffset += width
    bandHeight = Math.max(bandHeight, height)
  }
  return nodes.map(node => ({ ...node, position: positions.get(node.id)! }))
}

function graphData(analysis: Analysis, enabled: Kind[], focus: string, ghosts: boolean) {
  const mods = new Map(analysis.mods.map(mod => [mod.key, mod]))
  const visible = new Set(focus ? [focus] : mods.keys())
  const missing = new Map<string, Relation>()
  const edges: GraphEdge[] = []
  const parallels = new Map<string, GraphEdge[]>()
  for (const relation of analysis.relations) {
    if (!enabled.includes(relation.kind) || relation.status === 'inactive') continue
    if (!relation.provider && (!ghosts || !['missing', 'ambiguous', 'unverified', 'external'].includes(relation.status))) continue
    if (focus && relation.owner !== focus && relation.provider !== focus) continue
    const target = relation.provider ?? `?${mods.get(relation.owner)?.loader}:${relation.target}:${relation.status}`
    visible.add(relation.owner)
    if (relation.provider) visible.add(relation.provider)
    else missing.set(target, relation)
    const edge: GraphEdge = {
      id: relation.key, source: relation.owner, target,
      type: 'relation',
      markerEnd: { type: MarkerType.ArrowClosed, color: colors[relation.kind], width: 15, height: 15 },
      style: { stroke: colors[relation.kind], strokeWidth: 1.65, strokeDasharray: relation.kind === 'required' ? undefined : relation.kind === 'optional' ? '5 5' : '2 4' },
      ariaLabel: t("{0} vers {1}, {2}", mods.get(relation.owner)?.name, relation.target, kinds[relation.kind]),
    }
    edges.push(edge)
    const pair = [relation.owner, target].sort().join(' → ')
    const links = parallels.get(pair) ?? []
    links.push(edge)
    parallels.set(pair, links)
  }
  const nodes: GraphNode[] = [...visible].flatMap(key => {
    const mod = mods.get(key)
    return mod ? [{
      id: key, type: 'mod', position: { x: 0, y: 0 }, width: nodeWidth, height: nodeHeight,
      data: { title: mod.name, subtitle: `${mod.loader} · ${mod.id}`, ghost: false, state: '' },
      ariaLabel: mod.name,
    }] : []
  })
  for (const [key, relation] of missing) {
    nodes.push({
      id: key, type: 'mod', position: { x: 0, y: 0 }, width: nodeWidth, height: nodeHeight,
      data: { title: relation.target, subtitle: statuses[relation.status], ghost: true, state: '' },
      selectable: false, focusable: false,
    })
  }
  const placed = layout(nodes, edges)
  const positions = new Map(placed.map(node => [node.id, node.position]))
  for (const links of parallels.values()) {
    links.forEach((edge, index) => {
      const from = positions.get(edge.source)!
      const to = positions.get(edge.target)!
      const dx = to.x - from.x
      const dy = to.y - from.y
      let start: Position
      let end: Position
      if (edge.source === edge.target) {
        start = Position.Right
        end = Position.Top
      } else if (Math.abs(dx) > Math.abs(dy) * 1.5) {
        start = dx > 0 ? Position.Right : Position.Left
        end = dx > 0 ? Position.Left : Position.Right
      } else {
        start = dy > 0 ? Position.Bottom : Position.Top
        end = dy > 0 ? Position.Top : Position.Bottom
      }
      const bypass = dy === 0 && Math.abs(dx) > 300 ? -67 : dx === 0 && Math.abs(dy) > 130 ? -155 : 0
      edge.sourceHandle = `out-${start}`
      edge.targetHandle = `in-${end}`
      edge.data = { bend: bypass + (index - (links.length - 1) / 2) * Math.min(24, 130 / links.length) }
    })
  }
  return { nodes: placed, edges }
}

export function Graph({ analysis, selected, onSelect, impact, compact = false }: {
  analysis: Analysis | null; selected: string; onSelect: (key: string) => void; impact: Impact | null; compact?: boolean
}) {
  const [enabled, setEnabled] = useState<Kind[]>(['required', 'optional', 'incompatible'])
  const [focus, setFocus] = useState(false)
  const [ghosts, setGhosts] = useState(true)
  const focusKey = focus ? selected : ''
  const data = useMemo(() => analysis ? graphData(analysis, enabled, focusKey, ghosts) : null, [analysis, enabled, focusKey, ghosts])
  const nodes = useMemo(() => {
    const states = new Map<string, string>()
    if (impact && analysis) {
      impact.removed.forEach(key => states.set(key, 'removed'))
      impact.direct.forEach(effect => states.set(effect.mod, effect.certain ? 'direct' : 'possible'))
      impact.indirect.forEach(effect => states.set(effect.mod, effect.certain ? 'indirect' : 'possible'))
      const signals = new Set([...impact.optional, ...impact.cleared])
      analysis.relations.forEach(relation => {
        if (signals.has(relation.key) && !states.has(relation.owner)) states.set(relation.owner, 'optional-impact')
      })
    }
    return data?.nodes.map(node => ({
      ...node, selected: node.id === selected, data: { ...node.data, state: states.get(node.id) ?? '' },
    })) ?? []
  }, [data, selected, impact, analysis])
  const edges = useMemo(() => {
    const lost = new Set([...(impact?.newly_missing ?? []), ...(impact?.possible_missing ?? [])])
    return data?.edges.map(edge => ({
      ...edge, style: { ...edge.style, opacity: impact && !lost.has(edge.id) ? 0.42 : 1 },
    })) ?? []
  }, [data, impact])
  function toggle(kind: Kind) {
    setEnabled(current => current.includes(kind) ? current.filter(item => item !== kind) : [...current, kind])
  }

  return <section className={`panel graph-panel ${compact ? 'compact' : ''}`} aria-label={t("Graphe des dépendances")}>
    <div className="graph-toolbar">
      <div className="graph-toggles">{(Object.keys(kinds) as Kind[]).map(kind =>
        <button key={kind} className="graph-toggle" aria-pressed={enabled.includes(kind)} onClick={() => toggle(kind)}>
          <span className={`relation-mark ${kind}`} /> {kinds[kind]}
        </button>)}</div>
      {!compact && <div className="graph-options">
        <button className="graph-toggle" aria-pressed={ghosts} onClick={() => setGhosts(!ghosts)}>{t("Cibles non résolues")}</button>
        <button className="graph-toggle" aria-pressed={focus} disabled={!selected} onClick={() => setFocus(!focus)}><Crosshair size={14} /> {t("Voisinage")}</button>
      </div>}
    </div>
    <div className="graph-canvas">
      {nodes.length > 0
        ? <ReactFlow key={`${analysis?.id}/${focusKey}/${enabled.join()}/${ghosts}`}
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodeClick={(_, node) => { if (!node.data.ghost) onSelect(node.id) }}
            onNodeDoubleClick={(_, node) => { if (!node.data.ghost && !compact) setFocus(true) }}
            nodesDraggable={false} nodesConnectable={false} edgesFocusable={false} elementsSelectable
            fitView fitViewOptions={{ padding: 0.22, maxZoom: 1.15 }} minZoom={0.035} maxZoom={2}
            onlyRenderVisibleElements zoomOnDoubleClick={false}
            ariaLabelConfig={{ 'controls.ariaLabel': t("Contrôles de zoom"), 'controls.zoomIn.ariaLabel': t("Agrandir"), 'controls.zoomOut.ariaLabel': t("Réduire"), 'controls.fitView.ariaLabel': t("Recentrer") }}>
            <Background id="modscope-grid" variant={BackgroundVariant.Dots} gap={24} size={1.25} color="#34334b" />
            <Controls showInteractive={false} />
          </ReactFlow>
        : <Empty title={t("Aucun nœud à afficher")} body={t("Les mods reconnus apparaîtront ici après l’analyse.")} />}
    </div>
    <div className="graph-footer">
      <span>{t("La flèche va du mod déclarant vers la cible.")}</span>
      <span>{t("{0} nœuds · {1} relations", number(nodes.length), number(edges.length))}</span>
    </div>
    {impact && <div className="graph-impact-legend">
      <Badge color="red">{t("Archive retirée")}</Badge><Badge color="orange">{t("Direct")}</Badge><Badge color="purple">{t("Indirect")}</Badge>
      <Badge color="yellow">{t("Impact possible")}</Badge><Badge color="blue">{t("Lien facultatif ou incompatibilité")}</Badge>
    </div>}
  </section>
}
