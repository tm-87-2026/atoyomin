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
    (_input, init) => {
      requestInit = init
      return Promise.resolve(new Response('[{"webhook_event_id":"event"}]'))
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
  equal(
    new Headers(requestInit?.headers).get('prefer'),
    'resolution=ignore-duplicates,return=representation',
  )
  equal(
    String(requestInit?.body),
    JSON.stringify({
      url: 'https://example.com/article',
      title: '架空タイトル',
      line_user_id: 'fictional-user',
      webhook_event_id: 'fictional-event',
    }),
  )
})

Deno.test('returns duplicate on conflict and refuses missing or public-prefixed keys', async () => {
  const store = createArticleStore(
    'https://project.example',
    JSON.stringify([{ name: 'default', api_key: 'fictional-secret' }]),
    () => Promise.resolve(new Response('[]')),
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
