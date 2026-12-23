import { createWebhook } from './webhook.ts'

const config = {
  channelSecret: 'fictional-secret',
  channelAccessToken: 'fictional-token',
}
const encoder = new TextEncoder()
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    )
  }
}
async function signed(body: string, secret = config.channelSecret) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.sign('HMAC', key, encoder.encode(body)),
      ),
    ),
  )
}
async function request(body: string, signature?: string) {
  return new Request('https://example.invalid', {
    method: 'POST',
    body,
    headers: { 'x-line-signature': signature ?? await signed(body) },
  })
}
const textEvent = {
  webhookEventId: 'fictional-event',
  type: 'message',
  source: { type: 'user', userId: 'fictional-user' },
  message: { type: 'text', text: '架空本文\n日本語' },
  replyToken: 'fictional-reply',
}

Deno.test('signature rejection never calls the reply API, including invalid JSON before authentication', async () => {
  let calls = 0
  const handler = createWebhook(config, () => {
    calls++
    return Promise.resolve(new Response())
  })
  const body = JSON.stringify({ events: [textEvent] })
  for (
    const signature of [
      '',
      '%%%invalid',
      await signed(body, 'wrong-key'),
      await signed(body + '\n'),
      'YQ==',
    ]
  ) {
    equal((await handler(await request(body, signature))).status, 401)
  }
  equal((await handler(await request('not json', 'bad'))).status, 401)
  equal(
    (await handler(
      new Request('https://example.invalid', { method: 'POST', body }),
    )).status,
    401,
  )
  equal(calls, 0)
})

Deno.test('method, missing config, empty events and invalid authenticated envelopes', async () => {
  let calls = 0
  const fetcher = () => {
    calls++
    return Promise.resolve(new Response())
  }
  const handler = createWebhook(config, fetcher)
  equal((await handler(new Request('https://example.invalid'))).status, 405)
  for (
    const missing of [{}, { channelSecret: 'x' }, { channelAccessToken: 'x' }]
  ) {
    equal(
      (await createWebhook(missing, fetcher)(await request('{}'))).status,
      500,
    )
  }
  equal((await handler(await request('{\n"events": []\n}'))).status, 200)
  for (const body of ['{', 'null', '[]', '{}', '{"events": null}']) {
    equal((await handler(await request(body))).status, 400)
  }
  equal(calls, 0)
})

Deno.test('only one-to-one text events receive the URL guidance reply', async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  const handler = createWebhook(config, (url, init) => {
    calls.push({ url: String(url), init })
    return Promise.resolve(new Response())
  })
  const ignored = [
    null,
    {},
    { ...textEvent, type: 'follow' },
    { ...textEvent, source: { type: 'group' } },
    { ...textEvent, source: { type: 'room' } },
    { ...textEvent, message: { type: 'image' } },
    { ...textEvent, message: { type: 'text', text: 1 } },
    { ...textEvent, replyToken: '' },
    { ...textEvent, replyToken: null },
  ]
  const response = await handler(
    await request(
      JSON.stringify(
        {
          events: [...ignored, textEvent, {
            ...textEvent,
            webhookEventId: 'fictional-second-event',
            replyToken: 'fictional-second',
          }],
        },
        null,
        2,
      ),
    ),
  )
  equal(response.status, 200)
  equal(calls.length, 2)
  equal(calls[0].url, 'https://api.line.me/v2/bot/message/reply')
  equal(calls[0].init?.method, 'POST')
  equal(
    new Headers(calls[0].init?.headers).get('authorization'),
    'Bearer fictional-token',
  )
  equal(
    new Headers(calls[0].init?.headers).get('content-type'),
    'application/json',
  )
  equal(JSON.parse(String(calls[0].init?.body)), {
    replyToken: 'fictional-reply',
    messages: [{ type: 'text', text: '記事のURLを送ってください。' }],
  })
  equal(JSON.parse(String(calls[1].init?.body)).replyToken, 'fictional-second')
  equal(await response.text(), 'ok')
})

Deno.test('reply failures return 502, process every event once and never expose upstream data', async () => {
  for (const fail of ['http', 'exception']) {
    let calls = 0
    const logs: unknown[][] = []
    const original = console.error
    console.error = (...args: unknown[]) => {
      logs.push(args)
    }
    try {
      const handler = createWebhook(config, () => {
        calls++
        if (calls === 2) return Promise.resolve(new Response())
        if (fail === 'exception') {
          return Promise.reject(
            new Error('fictional-secret fictional-user 架空本文'),
          )
        }
        return Promise.resolve(
          new Response('fictional-secret fictional-user 架空本文', {
            status: 429,
          }),
        )
      })
      const response = await handler(
        await request(JSON.stringify({
          events: [textEvent, {
            ...textEvent,
            webhookEventId: 'fictional-second-event',
          }],
        })),
      )
      equal(response.status, 502)
      equal(calls, 2)
      equal(await response.text(), 'reply_failed')
      equal(
        logs,
        fail === 'http' ? [['reply_failed', 429]] : [['reply_failed']],
      )
    } finally {
      console.error = original
    }
  }
})

Deno.test('reply is aborted after five seconds without retry', async () => {
  let calls = 0
  let aborted = false
  const started = performance.now()
  const handler = createWebhook(config, (_url, init) => {
    calls++
    return new Promise<Response>((resolve, reject) => {
      // 未実装でもテストが終了できるよう、上限を設ける。
      const guard = setTimeout(() => resolve(new Response()), 5500)
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(guard)
        aborted = true
        reject(new Error('fictional-upstream-detail'))
      }, { once: true })
    })
  })
  const response = await handler(
    await request(JSON.stringify({ events: [textEvent] })),
  )
  equal(response.status, 502)
  equal(aborted, true)
  equal(calls, 1)
  if (performance.now() - started < 4900) {
    throw new Error('Aborted before the configured timeout')
  }
})

Deno.test('saves one extracted URL, retries replies for duplicate events and saves a later resend separately', async () => {
  const saves: unknown[] = []
  const replies: unknown[] = []
  const processedEvents = new Set<string>()
  let titleCalls = 0
  const handler = createWebhook(config, (_url, init) => {
    replies.push(JSON.parse(String(init?.body)))
    return Promise.resolve(new Response())
  }, {
    articleStore: {
      hasEvent: (eventId) => Promise.resolve(processedEvents.has(eventId)),
      save: (article) => {
        saves.push(article)
        if (processedEvents.has(article.webhook_event_id)) {
          return Promise.resolve('duplicate')
        }
        processedEvents.add(article.webhook_event_id)
        return Promise.resolve('saved')
      },
    },
    getTitle: () => {
      titleCalls++
      return Promise.resolve('架空タイトル')
    },
  })
  const first = {
    ...textEvent,
    message: { type: 'text', text: '気になる記事 https://example.com/story。' },
  }
  equal(
    (await handler(await request(JSON.stringify({ events: [first, first] }))))
      .status,
    200,
  )
  equal(saves.length, 1)
  equal(saves[0], {
    url: 'https://example.com/story',
    title: '架空タイトル',
    line_user_id: 'fictional-user',
    webhook_event_id: 'fictional-event',
  })
  equal(
    replies.map((reply) =>
      (reply as { messages: { text: string }[] }).messages[0].text
    ),
    ['記事を保存しました。'],
  )
  equal(titleCalls, 1)
  equal(
    (await handler(await request(JSON.stringify({ events: [first] })))).status,
    200,
  )
  equal(
    (replies[1] as { messages: { text: string }[] }).messages[0].text,
    '記事は保存済みです。',
  )
  const later = { ...first, webhookEventId: 'fictional-new-event' }
  equal(
    (await handler(await request(JSON.stringify({ events: [later] })))).status,
    200,
  )
  equal(saves.length, 2)
  equal(
    (saves[1] as { webhook_event_id: string }).webhook_event_id,
    'fictional-new-event',
  )
})

Deno.test('rejects no URL and multiple URLs without saving and never reports success after database failure', async () => {
  const saves: unknown[] = []
  const replies: string[] = []
  const handler = createWebhook(config, (_url, init) => {
    replies.push(
      (JSON.parse(String(init?.body)) as { messages: { text: string }[] })
        .messages[0].text,
    )
    return Promise.resolve(new Response())
  }, {
    articleStore: {
      hasEvent: () => Promise.resolve(false),
      save: (article) => {
        saves.push(article)
        return Promise.reject(
          new Error('fictional-user fictional-event fictional-secret'),
        )
      },
    },
    getTitle: () => Promise.resolve(null),
  })
  const events = [
    textEvent,
    {
      ...textEvent,
      webhookEventId: 'second-event',
      message: { type: 'text', text: 'https://a.example https://b.example' },
    },
    {
      ...textEvent,
      webhookEventId: 'third-event',
      message: { type: 'text', text: 'https://example.com/article' },
    },
  ]
  const original = console.error
  const logs: unknown[][] = []
  console.error = (...args: unknown[]) => logs.push(args)
  try {
    equal(
      (await handler(await request(JSON.stringify({ events })))).status,
      200,
    )
  } finally {
    console.error = original
  }
  equal(saves.length, 1)
  equal(replies, [
    '記事のURLを送ってください。',
    'URLは1件ずつ送ってください。',
    '記事を保存できませんでした。時間をおいてもう一度送ってください。',
  ])
  equal(logs, [['article_save_failed']])
})

Deno.test('acknowledges permanent duplicate reply failures and retries temporary failures', async () => {
  const event = {
    ...textEvent,
    message: { type: 'text', text: 'https://example.com/article' },
  }
  for (const failure of ['permanent', 'server', 'network']) {
    let saves = 0
    const handler = createWebhook(
      config,
      () => {
        if (failure === 'network') {
          return Promise.reject(new Error('fictional upstream detail'))
        }
        return Promise.resolve(
          new Response('upstream detail', {
            status: failure === 'permanent' ? 400 : 500,
          }),
        )
      },
      {
        articleStore: {
          hasEvent: () => Promise.resolve(true),
          save: () => {
            saves++
            return Promise.resolve('saved')
          },
        },
      },
    )
    equal(
      (await handler(await request(JSON.stringify({ events: [event] }))))
        .status,
      failure === 'permanent' ? 200 : 502,
    )
    equal(saves, 0)
  }
})

Deno.test('署名済みの連携指示は送信者の固定後に発行し、ハッシュだけを登録する', async () => {
  const code = 'a'.repeat(32)
  const message = {
    ...textEvent,
    message: { type: 'text', text: '連携 ' + code },
  }
  const calls: string[] = []
  const handler = createWebhook(config, (url, init) => {
    if (String(url).endsWith('/linkToken')) {
      calls.push(String(url))
      return Promise.resolve(Response.json({ linkToken: 'token+test' }))
    }
    const reply = JSON.parse(String(init?.body)).messages[0].text
    if (
      !reply.includes(
        'https://feature-92.atoyomin.pages.dev/account#linkToken=token%2Btest',
      )
    ) throw Error()
    calls.push('reply')
    return Promise.resolve(new Response())
  }, {
    linkStore: {
      claim(event, sender, start) {
        equal([event, sender, start], [
          message.webhookEventId,
          message.source.userId,
          code,
        ])
        calls.push('claim')
        return Promise.resolve('attempt')
      },
      setToken(id, sender, hash) {
        equal([id, sender, /^[0-9a-f]{64}$/.test(hash)], [
          'attempt',
          message.source.userId,
          true,
        ])
        calls.push('hash')
        return Promise.resolve(true)
      },
      finish() {
        throw Error()
      },
    },
  })
  const body = JSON.stringify({ events: [message, message] })
  equal((await handler(await request(body, 'bad'))).status, 401)
  equal(calls, [])
  equal((await handler(await request(body))).status, 200)
  equal(calls, [
    'claim',
    'https://api.line.me/v2/bot/user/fictional-user/linkToken',
    'hash',
    'reply',
  ])
})

Deno.test('連携成功には送信者とnonceが必要、失敗は送信者なしでも照合', async () => {
  const calls: unknown[] = []
  const handler = createWebhook(config, () => {
    throw Error()
  }, {
    linkStore: {
      claim() {
        throw Error()
      },
      setToken() {
        throw Error()
      },
      finish(...args) {
        calls.push(args)
        return Promise.resolve()
      },
    },
  })
  const event = {
    type: 'accountLink',
    webhookEventId: 'ok',
    source: textEvent.source,
    link: { result: 'ok', nonce: 'fictional-nonce' },
  }
  const body = JSON.stringify({
    events: [
      event,
      event,
      { ...event, webhookEventId: 'other', source: null },
      {
        ...event,
        webhookEventId: 'failed',
        source: undefined,
        link: { ...event.link, result: 'failed' },
      },
      { ...event, webhookEventId: 'unknown', link: { result: 'failed' } },
    ],
  })
  equal((await handler(await request(body, 'bad'))).status, 401)
  equal(calls, [])
  equal((await handler(await request(body))).status, 200)
  equal(calls, [['ok', 'fictional-user', 'fictional-nonce', true], [
    'failed',
    null,
    'fictional-nonce',
    false,
  ]])
})

Deno.test('署名済みの通知時刻だけを保存に渡し、欠落・不正値は不明として扱う', async () => {
  const times: unknown[] = []
  const handler = createWebhook(config, () => Promise.resolve(new Response()), {
    getTitle: () => Promise.resolve(null),
    articleStore: {
      hasEvent: () => Promise.resolve(false),
      save(_, time) {
        times.push(time)
        return Promise.resolve('saved')
      },
    },
  })
  const events = [
    1704067200000,
    undefined,
    '1704067200000',
    Number.MAX_SAFE_INTEGER,
  ].map((timestamp, i) => ({
    ...textEvent,
    timestamp,
    webhookEventId: String(i),
    message: { type: 'text', text: 'https://example.org' },
  }))
  equal((await handler(await request(JSON.stringify({ events })))).status, 200)
  equal(times, ['2024-01-01T00:00:00.000Z', null, null, null])
})
