import catalogs from './locales.json'

export const languages = ['en', 'fr', 'es', 'de', 'pt', 'it', 'ru', 'zh', 'ja', 'ar'] as const
type Language = typeof languages[number]

export function detectLanguage(preferred: string): Language {
  const base = preferred.toLowerCase().split(/[-_]/)[0]
  return languages.find(language => language === base) ?? 'en'
}

export const language = detectLanguage(navigator.language)
document.documentElement.lang = language
document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'

const catalog: Record<string, string> = language === 'fr' ? {} : catalogs[language]
document.title = t('MODSCOPE · Analyse de modpacks')

export function t(message: string, ...values: (string | number | undefined)[]): string {
  return (catalog[message] ?? message).replace(/\{(\d+)\}/g, (placeholder, index: string) =>
    values[Number(index)] === undefined ? placeholder : String(values[Number(index)]),
  )
}
