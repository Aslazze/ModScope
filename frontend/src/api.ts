import { language, t } from './i18n'
import type { Analysis, Impact, Profile } from './types'

async function request(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers)
  headers.set('X-Modscope', 'local')
  headers.set('X-Modscope-Language', language)
  let response: Response
  try {
    response = await fetch(`/api${path}`, { ...options, headers, cache: 'no-store' })
  } catch {
    throw new Error(t("Le serveur local est inaccessible. Vérifiez que MODSCOPE est démarré."))
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.detail === 'string' ? data.detail : t("Le serveur local a répondu avec une erreur ({0}).", response.status))
  }
  return response
}

export async function importMods(
  files: File[], profile: Profile, onProgress: (done: number, total: number, name: string) => void,
): Promise<Analysis> {
  const { max_files, max_file_bytes } = await (await request('/health')).json()
  if (files.length > max_files) throw new Error(t("Cet import contient {0} fichiers JAR. La limite est de {1}.", files.length, max_files))
  const { id } = await (await request('/imports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  })).json()
  for (const [index, file] of files.entries()) {
    onProgress(index, files.length, file.name)
    const query = new URLSearchParams({ name: file.name })
    const oversized = file.size > max_file_bytes
    if (oversized) query.set('omitted_size', String(file.size))
    await request(`/imports/${id}/files?${query}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: oversized ? undefined : file,
    })
  }
  onProgress(files.length, files.length, '')
  return (await request(`/imports/${id}/finish`, { method: 'POST' })).json()
}

export async function simulate(analysis: Analysis, key: string): Promise<Impact> {
  return (await request(`/analyses/${analysis.id}/simulate/${encodeURIComponent(key)}`, { method: 'POST' })).json()
}

export async function exportReport(analysis: Analysis, format: 'json' | 'md', impact: Impact | null) {
  const query = new URLSearchParams(impact ? { mod: impact.selected } : {})
  const response = await request(`/analyses/${analysis.id}/report/${format}?${query}`)
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `modscope-rapport.${format}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
