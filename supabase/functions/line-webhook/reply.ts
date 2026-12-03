export type ReplyResult = 'sent' | 'permanent_failure' | 'temporary_failure'

export async function replyToMessage(
  replyToken: string,
  accessToken: string,
  fetcher: typeof fetch,
  text: string,
): Promise<ReplyResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetcher('https://api.line.me/v2/bot/message/reply', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        replyToken,
        messages: [{
          type: 'text',
          text,
        }],
      }),
    })
    await response.body?.cancel()
    if (response.ok) return 'sent'
    console.error('reply_failed', response.status)
    return response.status === 408 || response.status === 425 ||
        response.status === 429 || response.status >= 500
      ? 'temporary_failure'
      : 'permanent_failure'
  } catch {
    console.error('reply_failed')
    return 'temporary_failure'
  } finally {
    clearTimeout(timer)
  }
}
