import { replyToMessage } from './reply.ts'

export interface LinkStore {
  claim(event: string, sender: string, code: string): Promise<string | null>
  setToken(attempt: string, sender: string, hash: string): Promise<boolean>
  finish(
    event: string,
    sender: string | null,
    nonce: string,
    success: boolean,
  ): Promise<void>
}

// 署名確認後に限り、返信先とトークン発行先を同じ1対1トークに固定する。
export async function replyWithLink(
  store: LinkStore,
  fetcher: typeof fetch,
  accessToken: string,
  replyToken: string,
  event: string,
  sender: string,
  code: string,
) {
  const attempt = await store.claim(event, sender, code)
  if (!attempt) return true
  const response = await fetcher(
    'https://api.line.me/v2/bot/user/' + encodeURIComponent(sender) +
      '/linkToken',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + accessToken },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    },
  )
  if (!response.ok) {
    await response.body?.cancel()
    throw Error()
  }
  const data: unknown = await response.json()
  if (
    typeof data !== 'object' || !data || !('linkToken' in data) ||
    typeof data.linkToken !== 'string' || !data.linkToken
  ) throw Error()
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(data.linkToken),
  )
  const hash = Array.from(
    new Uint8Array(digest),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('')
  if (!await store.setToken(attempt, sender, hash)) return true
  const url = 'https://feature-92.atoyomin.pages.dev/account#linkToken=' +
    encodeURIComponent(data.linkToken)
  return await replyToMessage(
    replyToken,
    accessToken,
    fetcher,
    '開始した本人だけがリンクを開き、同じアカウントで続けてください。リンクは共有しないでください。紐付けはアカウント画面からいつでも解除できます。\n' +
      url,
  ) === 'sent'
}
