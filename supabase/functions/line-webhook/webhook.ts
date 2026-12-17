import { type LinkStore, replyWithLink } from './line_link.ts'
import { replyToMessage } from './reply.ts'
import type { ReplyResult } from './reply.ts'
import { extractArticleUrls, fetchTitle } from './article.ts'
import type { ArticleStore } from './article_store.ts'

export interface WebhookConfig {
  channelSecret?: string
  channelAccessToken?: string
}

export interface WebhookDependencies {
  linkStore?: LinkStore | null
  articleStore?: ArticleStore | null
  getTitle?: (url: string) => Promise<string | null>
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function replySucceeded(result: ReplyResult) {
  return result === 'sent'
}

async function validSignature(
  body: ArrayBuffer,
  signature: string | null,
  secret: string,
) {
  if (!signature || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) return false
  const decoded = Uint8Array.from(
    atob(signature),
    (character) => character.charCodeAt(0),
  )
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  return crypto.subtle.verify('HMAC', key, decoded, body)
}

// 設定と通信を入口から渡し、秘密値や受信オブジェクトをログへ渡さない。
export function createWebhook(
  config: WebhookConfig,
  fetcher: typeof fetch = fetch,
  dependencies: WebhookDependencies = {},
) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return new Response('method_not_allowed', {
        status: 405,
        headers: { Allow: 'POST' },
      })
    }
    if (!config.channelSecret || !config.channelAccessToken) {
      return new Response('configuration_error', { status: 500 })
    }
    if ('articleStore' in dependencies && !dependencies.articleStore) {
      return new Response('configuration_error', { status: 500 })
    }
    const accessToken = config.channelAccessToken
    const body = await request.arrayBuffer()
    if (
      !await validSignature(
        body,
        request.headers.get('x-line-signature'),
        config.channelSecret,
      )
    ) return new Response('unauthorized', { status: 401 })
    let payload: unknown
    try {
      payload = JSON.parse(new TextDecoder().decode(body))
    } catch {
      return new Response('invalid_payload', { status: 400 })
    }
    if (!isRecord(payload) || !Array.isArray(payload.events)) {
      return new Response('invalid_payload', { status: 400 })
    }
    const results: boolean[] = []
    const seenEventIds = new Set<string>()
    for (const event of payload.events) {
      if (!isRecord(event)) continue
      const id = event.webhookEventId
      if (typeof id === 'string' && id) {
        if (seenEventIds.has(id)) continue
      }
      if (event.type === 'accountLink') {
        if (
          !dependencies.linkStore || typeof id !== 'string' || !id ||
          !isRecord(event.link)
        ) continue
        const { nonce, result } = event.link
        const sender = isRecord(event.source) && event.source.type === 'user' &&
            typeof event.source.userId === 'string'
          ? event.source.userId
          : null
        if (
          typeof nonce !== 'string' || !nonce ||
          (result !== 'ok' && result !== 'failed') ||
          (result === 'ok' && !sender)
        ) continue
        try {
          seenEventIds.add(id)
          await dependencies.linkStore.finish(
            id,
            sender,
            nonce,
            result === 'ok',
          )
        } catch {
          results.push(false)
        }
        continue
      }
      if (
        event.type !== 'message' ||
        !isRecord(event.source) || event.source.type !== 'user' ||
        typeof event.source.userId !== 'string' ||
        event.source.userId.length === 0 ||
        !isRecord(event.message) || event.message.type !== 'text' ||
        typeof event.message.text !== 'string' ||
        typeof event.replyToken !== 'string' || event.replyToken.length === 0
      ) {
        results.push(true)
        continue
      }

      if (typeof id === 'string' && id) seenEventIds.add(id)
      const code = /^連携\s+([0-9a-f]{32})$/.exec(event.message.text.trim())
        ?.[1]
      if (code && typeof id === 'string' && id && dependencies.linkStore) {
        try {
          results.push(
            await replyWithLink(
              dependencies.linkStore,
              fetcher,
              accessToken,
              event.replyToken,
              id,
              event.source.userId,
              code,
            ),
          )
        } catch {
          results.push(false)
        }
        continue
      }
      // 連携用リンクを誤って送り返しても保存やタイトル取得をしない。
      if (event.message.text.includes('#linkToken=')) {
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              '連携リンクは送信せず、ご本人が開いてください。',
            ),
          ),
        )
        continue
      }

      const urls = extractArticleUrls(event.message.text)
      if (urls.length === 0) {
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              '記事のURLを送ってください。',
            ),
          ),
        )
        continue
      }
      if (urls.length > 1) {
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              'URLは1件ずつ送ってください。',
            ),
          ),
        )
        continue
      }
      if (typeof event.webhookEventId !== 'string' || !event.webhookEventId) {
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              'メッセージを処理できませんでした。もう一度送信してください。',
            ),
          ),
        )
        continue
      }
      if (!dependencies.articleStore) {
        console.error('article_store_unavailable')
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              '記事を保存できませんでした。時間をおいてもう一度送ってください。',
            ),
          ),
        )
        continue
      }

      let saved: 'saved' | 'duplicate'
      try {
        if (await dependencies.articleStore.hasEvent(event.webhookEventId)) {
          const reply = await replyToMessage(
            event.replyToken,
            accessToken,
            fetcher,
            '記事は保存済みです。',
          )
          results.push(reply !== 'temporary_failure')
          continue
        }
        const title = await (dependencies.getTitle ?? fetchTitle)(urls[0])
        const timestamp = event.timestamp
        const eventAt =
          typeof timestamp === 'number' && Number.isSafeInteger(timestamp) &&
            timestamp > 0 && timestamp <= 8640000000000000
            ? new Date(timestamp).toISOString()
            : null
        saved = await dependencies.articleStore.save({
          url: urls[0],
          title,
          line_user_id: event.source.userId,
          webhook_event_id: event.webhookEventId,
        }, eventAt)
      } catch {
        console.error('article_save_failed')
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              '記事を保存できませんでした。時間をおいてもう一度送ってください。',
            ),
          ),
        )
        continue
      }
      if (saved === 'duplicate') {
        const reply = await replyToMessage(
          event.replyToken,
          accessToken,
          fetcher,
          '記事は保存済みです。',
        )
        results.push(reply !== 'temporary_failure')
      } else {
        results.push(
          replySucceeded(
            await replyToMessage(
              event.replyToken,
              accessToken,
              fetcher,
              '記事を保存しました。',
            ),
          ),
        )
      }
    }
    return results.every(Boolean)
      ? new Response('ok')
      : new Response('reply_failed', { status: 502 })
  }
}
