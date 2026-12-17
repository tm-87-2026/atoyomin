import type { LinkStore } from './line_link.ts'
import type { Database } from '../../../src/lib/database.types.ts'

type ArticleInsert = Database['public']['Tables']['articles']['Insert']
const storeTimeoutMs = 5000

export interface ArticleStore {
  hasEvent(eventId: string): Promise<boolean>
  save(
    article: ArticleInsert,
    eventAt?: string | null,
  ): Promise<'saved' | 'duplicate'>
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
): (ArticleStore & LinkStore) | null {
  const secretKey = readDefaultSecret(secretKeys)
  if (!supabaseUrl || !secretKey) return null
  let endpoint: URL
  try {
    endpoint = new URL(
      '/rest/v1/rpc/',
      supabaseUrl,
    )
    if (endpoint.protocol !== 'https:' && endpoint.hostname !== 'localhost') {
      return null
    }
  } catch {
    return null
  }

  const rpc = (
    name: keyof Database['public']['Functions'],
    body: Record<string, string | boolean | null>,
  ) => {
    return fetchRows(fetcher, new URL(name, endpoint), {
      method: 'POST',
      redirect: 'error',
      headers: {
        apikey: secretKey,
        authorization: 'Bearer ' + secretKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    })
  }
  return {
    async claim(event, sender, code) {
      const response = await rpc('claim_line_link', {
        p_event_id: event,
        p_sender: sender,
        p_code: code,
      })
      if (response !== null && typeof response !== 'string') throw Error()
      return response
    },
    async setToken(attempt, sender, hash) {
      return await rpc('set_line_token', {
        p_attempt_id: attempt,
        p_sender: sender,
        p_token_hash: hash,
      }) === true
    },
    async finish(event, sender, nonce, success) {
      await rpc('finish_line_link', {
        p_event_id: event,
        p_sender: sender,
        p_nonce: nonce,
        p_success: success,
      })
    },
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
    async save(article, eventAt = null) {
      const saved = await rpc('save_article', {
        p_event_id: article.webhook_event_id,
        p_sender: article.line_user_id,
        p_url: article.url,
        p_title: article.title ?? null,
        p_event_at: eventAt,
      })
      if (typeof saved !== 'boolean') throw Error()
      return saved ? 'saved' : 'duplicate'
    },
  }
}
