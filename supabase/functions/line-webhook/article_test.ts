import {
  extractArticleUrls,
  fetchTitle,
  isPublicAddress,
  parseHttpResponse,
  titleFromHtml,
} from './article.ts'

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    )
  }
}

Deno.test('extracts a single HTTP URL from plain and shared text', () => {
  equal(extractArticleUrls('https://example.com/story'), [
    'https://example.com/story',
  ])
  equal(
    extractArticleUrls('記事タイトル https://example.com/story。あとで読む'),
    ['https://example.com/story'],
  )
  equal(extractArticleUrls('http://example.com/a_(b).'), [
    'http://example.com/a_(b)',
  ])
})

Deno.test('rejects non-HTTP schemes and distinguishes no URL from multiple URLs', () => {
  equal(extractArticleUrls('javascript:alert(1) mailto:a@example.com'), [])
  equal(
    extractArticleUrls('https://example.com/a https://example.org/b'),
    ['https://example.com/a', 'https://example.org/b'],
  )
})

Deno.test('extracts a bounded, decoded HTML title', () => {
  equal(
    titleFromHtml('<html><head><title>A &amp; B</title></head></html>'),
    'A & B',
  )
  equal(titleFromHtml('<title>  </title>'), null)
  equal(titleFromHtml('<p>no title</p>'), null)
})

Deno.test('rejects private and special IP ranges', () => {
  for (
    const address of [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.1.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '2001:db8::1',
      '2001:100::1',
      '2002::1',
      '3fff::1',
    ]
  ) {
    if (isPublicAddress(address)) throw new Error('Private address accepted')
  }
  for (const address of ['8.8.8.8', '2606:4700:4700::1111']) {
    if (!isPublicAddress(address)) throw new Error('Public address rejected')
  }
})

Deno.test('parses bounded HTTP status, headers, body and chunked responses', async () => {
  const plain = parseHttpResponse(new TextEncoder().encode(
    'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 3\r\n\r\nabc',
  ))
  equal(plain.status, 200)
  equal(await plain.text(), 'abc')
  const chunked = parseHttpResponse(new TextEncoder().encode(
    'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n0\r\n\r\n',
  ))
  equal(await chunked.text(), 'abc')
  equal(chunked.headers.get('transfer-encoding'), null)
  for (
    const response of [
      'HTTP/1.1 101 Switching Protocols\r\n\r\n',
      'HTTP/1.1 200 OK\r\nContent-Length: invalid\r\n\r\n',
      'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2x\r\nab\r\n0\r\n\r\n',
    ]
  ) {
    let rejected = false
    try {
      parseHttpResponse(new TextEncoder().encode(response))
    } catch {
      rejected = true
    }
    equal(rejected, true)
  }
  let oversizedRejected = false
  try {
    parseHttpResponse(new Uint8Array(512 * 1024 + 1))
  } catch {
    oversizedRejected = true
  }
  equal(oversizedRejected, true)
})

Deno.test('fetches titles only after public DNS checks and revalidates redirects', async () => {
  const resolvedHosts: string[] = []
  let requests = 0
  const network = {
    resolve: (hostname: string) => {
      resolvedHosts.push(hostname)
      return Promise.resolve([{ address: '8.8.8.8', family: 4 as const }])
    },
    request: () => {
      requests++
      return Promise.resolve(
        new Response('<title>Safe &amp; sound</title>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      )
    },
  }
  equal(
    await fetchTitle('https://article.example/page', network),
    'Safe & sound',
  )
  equal(resolvedHosts, ['article.example'])
  equal(requests, 1)

  let unsafeRequestCalled = false
  equal(
    await fetchTitle('https://article.example/page', {
      resolve: () =>
        Promise.resolve([
          { address: '8.8.8.8', family: 4 },
          { address: '10.0.0.2', family: 4 },
        ]),
      request: () => {
        unsafeRequestCalled = true
        return Promise.resolve(new Response())
      },
    }),
    null,
  )
  equal(unsafeRequestCalled, false)

  const redirectHosts: string[] = []
  let redirectRequests = 0
  equal(
    await fetchTitle('https://article.example/start', {
      resolve: (hostname: string) => {
        redirectHosts.push(hostname)
        return Promise.resolve([{
          address: hostname === 'internal.example' ? '127.0.0.1' : '8.8.8.8',
          family: 4,
        }])
      },
      request: () => {
        redirectRequests++
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { location: 'http://internal.example/secret' },
          }),
        )
      },
    }),
    null,
  )
  equal(redirectHosts, ['article.example', 'internal.example'])
  equal(redirectRequests, 1)
})

Deno.test('limits redirects and stops title retrieval after the deadline', async () => {
  let redirectRequests = 0
  equal(
    await fetchTitle('https://article.example/start', {
      resolve: () => Promise.resolve([{ address: '8.8.8.8', family: 4 }]),
      request: () => {
        redirectRequests++
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { location: `/redirect-${redirectRequests}` },
          }),
        )
      },
    }),
    null,
  )
  equal(redirectRequests, 4)

  let aborted = false
  const started = performance.now()
  equal(
    await fetchTitle('https://article.example/slow', {
      timeoutMs: 10,
      resolve: () => Promise.resolve([{ address: '8.8.8.8', family: 4 }]),
      request: (_url, _address, signal) =>
        new Promise<Response>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(new Error('slow'))
          }, { once: true })
        }),
    }),
    null,
  )
  equal(aborted, true)
  if (performance.now() - started > 1000) {
    throw new Error('Title timeout was not bounded')
  }
})
