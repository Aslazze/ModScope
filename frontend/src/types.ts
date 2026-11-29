import { language, t } from './i18n'
export type Loader = 'Fabric' | 'Forge'
export type Kind = 'required' | 'optional' | 'incompatible'
export type Status = 'matched' | 'missing' | 'optional_missing' | 'mismatch' | 'declared'
  | 'clear' | 'unverified' | 'ambiguous' | 'external' | 'inactive'

export interface Profile {
  side: 'client' | 'server'
  minecraft: string
  java: string
  fabricloader: string
  forge: string
}

export interface Mod {
  key: string
  id: string
  name: string
  version: string
  loader: Loader
  archive: string
  source: string
  side: 'client' | 'server' | 'both'
  provides: string[]
}

export interface Relation {
  key: string
  owner: string
  target: string
  provider: string | null
  kind: Kind
  status: Status
  ranges: string[]
  source: string
  rule: string
  explanation: string
}

export interface Issue {
  code: string
  level: 'error' | 'warning' | 'info'
  message: string
  source: string
  mods: string[]
}

export interface Analysis {
  id: string
  profile: Profile
  files: number
  mods: Mod[]
  relations: Relation[]
  issues: Issue[]
}

export interface Effect {
  mod: string
  cause: string
  path: string[]
  certain: boolean
}

export interface Impact {
  selected: string
  removed: string[]
  direct: Effect[]
  indirect: Effect[]
  newly_missing: string[]
  possible_missing: string[]
  optional: string[]
  cleared: string[]
  unaffected: string[]
}

export const kinds: Record<Kind, string> = {
  required: t("Obligatoire"), optional: t("Facultative"), incompatible: t("Incompatibilité"),
}

export const statuses: Record<Status, string> = {
  matched: t("Satisfaite"), missing: t("Manquante"), optional_missing: t("Facultative absente"),
  mismatch: t("Version hors plage"), declared: t("Déclaration applicable"), clear: t("Déclaration sans correspondance"),
  unverified: t("Non vérifié"), ambiguous: t("Fournisseur ambigu"), external: t("Externe · Non vérifié"),
  inactive: t("Hors profil"),
}

export const statusColor: Record<Status, string> = {
  matched: 'green', missing: 'red', optional_missing: 'neutral', mismatch: 'orange',
  declared: 'orange', clear: 'neutral', unverified: 'orange', ambiguous: 'orange',
  external: 'blue', inactive: 'neutral',
}

export const defaultProfile: Profile = { side: 'client', minecraft: '', java: '', fabricloader: '', forge: '' }
export const number = (value: number) => value.toLocaleString(language)
