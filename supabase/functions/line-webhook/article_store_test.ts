import { createArticleStore } from './article_store.ts'

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    )
  }
}

Deno.test('uses only the default server secret and sends an atomic event-key insert', async () => {
  let requestInit: RequestInit | undefined
  const store = createArticleStore(
    'https://project.example',
    JSON.stringify([{ name: 'default', api_key: 'fictional-secret' }]),
    (input, init) => {
      if (init?.method === 'POST') {
        equal(String(input), 'https://project.example/rest/v1/rpc/save_article')
      }
      requestInit = init
      return Promise.resolve(
        new Response(init?.method === 'POST' ? 'true' : '[{"id":"event"}]'),
      )
    },
  )
  if (!store) throw new Error('Expected configured store')
  equal(await store.hasEvent('fictional-event'), true)
  equal(
    await store.save({
      url: 'https://example.com/article',
      title: '架空タイトル',
      line_user_id: 'fictional-user',
      webhook_event_id: 'fictional-event',
    }),
    'saved',
  )
  equal(new Headers(requestInit?.headers).get('apikey'), 'fictional-secret')
  equal(JSON.parse(String(requestInit?.body)), {
    p_event_id: 'fictional-event',
    p_sender: 'fictional-user',
    p_url: 'https://example.com/article',
    p_title: '架空タイトル',
    p_event_at: null,
  })
})

Deno.test('returns duplicate on conflict and refuses missing or public-prefixed keys', async () => {
  const store = createArticleStore(
    'https://project.example',
    JSON.stringify([{ name: 'default', api_key: 'fictional-secret' }]),
    (_input, init) =>
      Promise.resolve(new Response(init?.method === 'POST' ? 'false' : '[]')),
  )
  if (!store) throw new Error('Expected configured store')
  equal(await store.hasEvent('fictional-event'), false)
  equal(
    await store.save({
      url: 'https://example.com/article',
      title: null,
      line_user_id: 'fictional-user',
      webhook_event_id: 'fictional-event',
    }),
    'duplicate',
  )
  equal(createArticleStore('https://project.example', undefined), null)
  equal(
    createArticleStore('https://project.example', '{"publishable":"x"}'),
    null,
  )
})
