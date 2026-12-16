const PROVIDER_ID = 'tencent-wsa'
const ENDPOINT = 'https://api.wsa.cloud.tencent.com/SearchPro'
const CONTENT_TYPE = 'application/json; charset=UTF-8'
const API_KEY_ENV = 'WSA_API_KEY'
const TIMEOUT_MS = 10_000

/** Flagship-only options. Remove Mode / Deeplinks when downgrading to the general edition. */
const MODE = 2 // 0 = web sources, 1 = authoritative vertical sources, 2 = mixed
const DEEPLINKS = true
const INDUSTRY = undefined // optional: 'gov' | 'news' | 'acad' | 'finance'
const MAX_SOURCES = 10

/** Cordis plugin name used by loader diagnostics. */
export const name = 'wsa-search'

/** The web seam this provider registers into. */
export const inject = ['web']

/** One service API KEY, created in the WSA console under "Service API KEY". */
function apiKey() {
  const value = process.env[API_KEY_ENV]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/** WSA returns dates like 2025/02/26 09:37:00; the seam wants an ISO-8601 string. */
function isoDate(value) {
  if (typeof value !== 'string') return undefined
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(value)
  if (!match) return undefined
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

function parsePage(page) {
  let doc
  try {
    doc = JSON.parse(page)
  } catch {
    return undefined
  }
  if (!doc || typeof doc.url !== 'string' || !doc.url) return undefined
  const source = { url: doc.url }
  if (typeof doc.title === 'string' && doc.title) source.title = doc.title
  if (typeof doc.passage === 'string' && doc.passage) source.snippet = doc.passage
  if (typeof doc.content === 'string' && doc.content) source.summary = doc.content
  const publishedAt = isoDate(doc.date)
  if (publishedAt) source.publishedAt = publishedAt
  return {
    source,
    authority: typeof doc.authority_level === 'number' ? doc.authority_level : 0,
    score: typeof doc.score === 'number' ? doc.score : 0,
    deeplinks: Array.isArray(doc.deeplinks) ? doc.deeplinks : [],
  }
}

const provider = {
  id: PROVIDER_ID,
  title: 'Yuanbao search (WSA)',
  description: {
    en: 'Uses Tencent Cloud Yuanbao Search (SearchPro) through the service API KEY mode. Pay-as-you-go, billed per 1,000 calls; needs WSA_API_KEY.',
    zh: '用服务 API KEY 方式调用腾讯云元宝搜索 SearchPro，按量后付费（按千次调用计费），需要 WSA_API_KEY。',
  },
  /** Cheap local check; never makes a network call. */
  available() {
    return apiKey() !== undefined
  },
  async search(request, signal) {
    const key = apiKey()
    if (!key) {
      throw new Error(`WSASearch: missing ${API_KEY_ENV}`)
    }
    const payload = JSON.stringify({
      Query: request.query,
      Cnt: MAX_SOURCES,
      Switch: 'open_summary',
      Mode: MODE,
      Deeplinks: DEEPLINKS,
      ...(INDUSTRY ? { Industry: INDUSTRY } : {}),
    })
    const headers = {
      Authorization: `Bearer ${key}`,
      'Content-Type': CONTENT_TYPE,
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    const onAbort = () => controller.abort()
    if (signal?.aborted) controller.abort()
    else signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers,
        body: payload,
        signal: controller.signal,
      })
      const text = await response.text()
      if (!response.ok) {
        throw new Error(`WSASearch: HTTP ${response.status} ${text.slice(0, 500)}`)
      }
      let body
      try {
        body = JSON.parse(text)
      } catch {
        throw new Error(`WSASearch: invalid JSON ${text.slice(0, 300)}`)
      }
      const result = body.Response ?? {}
      if (result.Error) {
        throw new Error(`WSASearch: ${result.Error.Code} ${result.Error.Message}`)
      }
      const pages = Array.isArray(result.Pages) ? result.Pages : []
      const parsed = pages.map(parsePage).filter(Boolean)
      // Flagship-only authority_level (0-5) breaks ties before the relevance score.
      parsed.sort((a, b) => b.authority - a.authority || b.score - a.score)
      const sources = parsed.map(entry => entry.source)
      // Flagship-only deeplinks fill in only when the main results fell short.
      if (sources.length < MAX_SOURCES) {
        const seen = new Set(sources.map(source => source.url))
        for (const entry of parsed) {
          for (const link of entry.deeplinks) {
            if (sources.length >= MAX_SOURCES) break
            if (!link || typeof link.url !== 'string' || !link.url || seen.has(link.url)) continue
            seen.add(link.url)
            const extra = { url: link.url }
            if (typeof link.title === 'string' && link.title) {
              extra.title = link.title
              extra.snippet = `相关链接：${link.title}`
            }
            sources.push(extra)
          }
        }
      }
      return { sources, truncated: false }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  },
}

/** Register the WSA search provider with `ctx.web`. */
export function apply(ctx) {
  ctx.web.registerSearchProvider(provider)
}
