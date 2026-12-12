import type { Database } from '../../../src/lib/database.types.ts'

type ArticleInsert = Database['public']['Tables']['articles']['Insert']
const storeTimeoutMs = 5000

export interface ArticleStore {
  hasEvent(eventId: string): Promise<boolean>
  save(article: ArticleInsert): Promise<'saved' | 'duplicate'>
}

async function fetchRows(
  fetcher: typeof fetch,
  input: URL,
  init: RequestInit,
): Promise<unknown> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), storeTimeoutMs)
  try {
    const response = await fetcher(input, {
      ...init,
      signal: controller.signal,
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('article_store_failed')
    }
    return await response.json()
  } catch {
    throw new Error('article_store_failed')
  } finally {
    clearTimeout(timeout)
  }
}

function readDefaultSecret(value: string | undefined): string | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (Array.isArray(parsed)) {
      const entry = parsed.find((candidate) =>
        typeof candidate === 'object' && candidate !== null &&
        'name' in candidate && candidate.name === 'default'
      )
      if (
        typeof entry === 'object' && entry !== null && 'api_key' in entry &&
        typeof entry.api_key === 'string'
      ) return entry.api_key
      if (
        typeof entry === 'object' && entry !== null && 'value' in entry &&
        typeof entry.value === 'string'
      ) return entry.value
    }
    if (typeof parsed === 'object' && parsed !== null && 'default' in parsed) {
      const defaultEntry = parsed.default
      if (typeof defaultEntry === 'string') return defaultEntry
      if (
        typeof defaultEntry === 'object' && defaultEntry !== null &&
        'api_key' in defaultEntry && typeof defaultEntry.api_key === 'string'
      ) return defaultEntry.api_key
    }
  } catch {
    return null
  }
  return null
}

export function createArticleStore(
  supabaseUrl: string | undefined,
  secretKeys: string | undefined,
  fetcher: typeof fetch = fetch,
): ArticleStore | null {
  const secretKey = readDefaultSecret(secretKeys)
  if (!supabaseUrl || !secretKey) return null
  let endpoint: URL
  try {
    endpoint = new URL(
      '/rest/v1/articles?on_conflict=webhook_event_id',
      supabaseUrl,
    )
    if (endpoint.protocol !== 'https:' && endpoint.hostname !== 'localhost') {
      return null
    }
  } catch {
    return null
  }

  return {
    async hasEvent(eventId) {
      const lookup = new URL('/rest/v1/articles', endpoint)
      lookup.searchParams.set('select', 'id')
      lookup.searchParams.set('webhook_event_id', `eq.${eventId}`)
      lookup.searchParams.set('limit', '1')
      const rows: unknown = await fetchRows(fetcher, lookup, {
        headers: {
          apikey: secretKey,
          authorization: `Bearer ${secretKey}`,
        },
      })
      return Array.isArray(rows) && rows.length > 0
    },
    async save(article) {
      const rows: unknown = await fetchRows(fetcher, endpoint, {
        method: 'POST',
        headers: {
          apikey: secretKey,
          authorization: `Bearer ${secretKey}`,
          'content-type': 'application/json',
          prefer: 'resolution=ignore-duplicates,return=representation',
        },
        body: JSON.stringify(article),
      })
      return Array.isArray(rows) && rows.length > 0 ? 'saved' : 'duplicate'
    },
  }
}
