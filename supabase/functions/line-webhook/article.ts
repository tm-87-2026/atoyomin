const maxResponseBytes = 512 * 1024
const maxHeaderBytes = 16 * 1024
const requestTimeoutMs = 5000
const maxRedirects = 3

export function extractArticleUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'「」『』。、！？；：]+/giu) ??
    []
  return matches.map((match) => {
    let candidate = match.replace(/[.,!?;:，．！？；：、。]+$/u, '')
    while (/[)\]}]$/u.test(candidate)) {
      const closing = candidate.at(-1)
      const opening = closing === ')' ? '(' : closing === ']' ? '[' : '{'
      if (
        (candidate.match(new RegExp(`\\${closing}`, 'gu'))?.length ?? 0) >
          (candidate.match(new RegExp(`\\${opening}`, 'gu'))?.length ?? 0)
      ) candidate = candidate.slice(0, -1)
      else break
    }
    try {
      const url = new URL(candidate)
      if (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.hostname && !url.username && !url.password
      ) return url.toString()
    } catch {
      // URLとして成立しない部分文字列は保存候補から除外する。
    }
    return ''
  }).filter(Boolean)
}

function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/giu,
    (entity, name: string) => {
      const lower = name.toLowerCase()
      if (lower === 'amp') return '&'
      if (lower === 'lt') return '<'
      if (lower === 'gt') return '>'
      if (lower === 'quot') return '"'
      if (lower === 'apos') return "'"
      if (lower === 'nbsp') return ' '
      const codePoint = lower.startsWith('#x')
        ? Number.parseInt(lower.slice(2), 16)
        : Number.parseInt(lower.slice(1), 10)
      return Number.isFinite(codePoint) && codePoint > 0 &&
          codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity
    },
  ).replace(/\s+/gu, ' ').trim()
}

export function titleFromHtml(html: string): string | null {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/iu.exec(html)
  if (!match) return null
  const title = decodeEntities(match[1].replace(/<[^>]*>/gu, ''))
  return title ? title.slice(0, 500) : null
}

function ipv4Number(address: string): number[] | null {
  const octets = address.split('.').map(Number)
  return octets.length === 4 &&
      octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    ? octets
    : null
}

function ipv6Number(address: string): bigint | null {
  let value = address.toLowerCase().split('%')[0]
  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':')
    const ipv4 = ipv4Number(value.slice(lastColon + 1))
    if (!ipv4) return null
    value = `${value.slice(0, lastColon)}:${
      ((ipv4[0] << 8) | ipv4[1]).toString(16)
    }:${((ipv4[2] << 8) | ipv4[3]).toString(16)}`
  }
  const halves = value.split('::')
  if (halves.length > 2) return null
  const left = halves[0] ? halves[0].split(':') : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - left.length - right.length
  if (
    (halves.length === 1 && missing !== 0) ||
    (halves.length === 2 && missing < 1)
  ) return null
  const groups = [...left, ...Array(missing).fill('0'), ...right]
  if (
    groups.length !== 8 || groups.some((part) => !/^[\da-f]{1,4}$/u.test(part))
  ) return null
  return groups.reduce(
    (result, part) => (result << 16n) | BigInt(`0x${part}`),
    0n,
  )
}

export function isPublicAddress(address: string): boolean {
  const ipv4 = ipv4Number(address)
  if (ipv4) {
    const [a, b, c] = ipv4
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
  }
  const ipv6 = ipv6Number(address)
  if (ipv6 === null) return false
  const mappedPrefix = 0xffffn << 32n
  if ((ipv6 >> 32n) === mappedPrefix) {
    const mapped = [
      Number((ipv6 >> 24n) & 255n),
      Number((ipv6 >> 16n) & 255n),
      Number((ipv6 >> 8n) & 255n),
      Number(ipv6 & 255n),
    ].join('.')
    return isPublicAddress(mapped)
  }
  const globalUnicast = ipv6 >> 125n === 1n
  const first23Bits = ipv6 >> 105n
  const protocolAssignments = first23Bits >= (0x2001n << 7n) &&
    first23Bits <= ((0x2001n << 7n) | 0x7fn)
  const transition = ipv6 >> 112n === 0x2002n
  const documentation = ipv6 >> 108n === 0x3fff0n
  const documentationExample = ipv6 >> 96n === 0x20010db8n
  return globalUnicast && !protocolAssignments && !transition &&
    !documentation && !documentationExample
}

export type AddressRecord = { address: string; family: 4 | 6 }

export interface ArticleNetwork {
  resolve?: (hostname: string) => Promise<AddressRecord[]>
  request?: (
    url: URL,
    address: AddressRecord,
    signal: AbortSignal,
  ) => Promise<Response>
  timeoutMs?: number
}

async function resolvePublicAddresses(
  hostname: string,
): Promise<AddressRecord[]> {
  const normalizedHostname = hostname.replace(/^\[|\]$/gu, '').toLowerCase()
  hostname = normalizedHostname.replace(/\.$/u, '')
  if (hostname === 'localhost') throw new Error('unsafe_host')
  const literal = ipv4Number(hostname) || ipv6Number(hostname)
  const records: AddressRecord[] = literal
    ? [{ address: hostname, family: hostname.includes(':') ? 6 : 4 }]
    : []
  if (!literal) {
    for (
      const record of await Promise.allSettled([
        Deno.resolveDns(hostname, 'A'),
        Deno.resolveDns(hostname, 'AAAA'),
      ])
    ) {
      if (record.status === 'fulfilled') {
        records.push(...record.value.map((address) => ({
          address,
          family: address.includes(':') ? 6 as const : 4 as const,
        })))
      }
    }
  }
  if (
    records.length === 0 ||
    records.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new Error('unsafe_dns_result')
  }
  return records
}

function withDeadline<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('request_timeout'))
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('request_timeout'))
    signal.addEventListener('abort', abort, { once: true })
    operation.then(
      (value) => {
        signal.removeEventListener('abort', abort)
        if (signal.aborted) {
          if (
            typeof value === 'object' && value !== null && 'close' in value &&
            typeof value.close === 'function'
          ) value.close()
          reject(new Error('request_timeout'))
          return
        }
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}

async function writeAll(
  connection: Deno.Conn,
  bytes: Uint8Array,
  signal: AbortSignal,
): Promise<void> {
  let offset = 0
  while (offset < bytes.length) {
    offset += await withDeadline(
      connection.write(bytes.subarray(offset)),
      signal,
    )
  }
}

async function readResponse(
  connection: Deno.Conn,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  let total = 0
  const buffer = new Uint8Array(8192)
  while (true) {
    const count = await withDeadline(connection.read(buffer), signal)
    if (count === null) break
    total += count
    if (total > maxResponseBytes) throw new Error('response_too_large')
    chunks.push(buffer.slice(0, count))
  }
  const response = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    response.set(chunk, offset)
    offset += chunk.length
  }
  return response
}

function decodeChunked(body: Uint8Array): Uint8Array {
  const output: number[] = []
  let offset = 0
  while (offset < body.length) {
    const lineEnd = body.indexOf(10, offset)
    if (lineEnd < 1 || body[lineEnd - 1] !== 13) {
      throw new Error('invalid_chunk')
    }
    const sizeLine = new TextDecoder().decode(
      body.subarray(offset, lineEnd - 1),
    )
    if (!/^[\da-f]+(?:;[^\r\n]*)?$/iu.test(sizeLine)) {
      throw new Error('invalid_chunk')
    }
    const size = Number.parseInt(sizeLine.split(';')[0], 16)
    if (!Number.isFinite(size) || size < 0) throw new Error('invalid_chunk')
    if (size === 0) break
    const start = lineEnd + 1
    if (start + size > body.length) throw new Error('invalid_chunk')
    for (const byte of body.subarray(start, start + size)) output.push(byte)
    if (body[start + size] !== 13 || body[start + size + 1] !== 10) {
      throw new Error('invalid_chunk')
    }
    offset = start + size + 2
  }
  return Uint8Array.from(output)
}

export function parseHttpResponse(bytes: Uint8Array): Response {
  if (bytes.length > maxResponseBytes) throw new Error('response_too_large')
  const separator = bytes.findIndex((byte, index) =>
    byte === 10 && index > 0 && bytes[index - 1] === 13 &&
    bytes[index - 2] === 10 && bytes[index - 3] === 13
  )
  if (separator < 0 || separator + 1 > maxHeaderBytes) {
    throw new Error('invalid_response')
  }
  const headerEnd = separator + 1
  const headers = new TextDecoder().decode(bytes.subarray(0, headerEnd))
  const status = Number(/^HTTP\/1\.[01] (\d{3})\b/u.exec(headers)?.[1])
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    throw new Error('invalid_response')
  }
  const body = bytes.subarray(headerEnd)
  const headerMap = new Headers()
  for (const line of headers.split('\r\n').slice(1)) {
    const colon = line.indexOf(':')
    if (colon > 0) {
      headerMap.append(
        line.slice(0, colon).trim(),
        line.slice(colon + 1).trim(),
      )
    }
  }
  const transferEncoding = headerMap.get('transfer-encoding') ?? ''
  if (
    transferEncoding &&
    (!/^chunked$/iu.test(transferEncoding) || headerMap.has('content-length'))
  ) throw new Error('invalid_response')
  const contentLengthHeader = headerMap.get('content-length')
  const contentLength = contentLengthHeader === null
    ? null
    : Number(contentLengthHeader)
  if (
    contentLength !== null &&
    (!Number.isSafeInteger(contentLength) || contentLength < 0 ||
      contentLength > maxResponseBytes)
  ) {
    throw new Error('response_too_large')
  }
  const content = /chunked/iu.test(transferEncoding)
    ? decodeChunked(body)
    : body
  if (
    contentLength !== null && !transferEncoding && contentLength !== body.length
  ) throw new Error('invalid_response')
  if (content.length > maxResponseBytes) throw new Error('response_too_large')
  if (/chunked/iu.test(transferEncoding)) {
    headerMap.delete('transfer-encoding')
    headerMap.delete('content-length')
  }
  const bodyCopy = new Uint8Array(content.length)
  bodyCopy.set(content)
  return new Response(bodyCopy.buffer, { status, headers: headerMap })
}

async function requestPage(
  url: URL,
  address: AddressRecord,
  signal: AbortSignal,
): Promise<Response> {
  const plainConnection: Deno.TcpConn = await withDeadline(
    Deno.connect({
      hostname: address.address,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      transport: 'tcp',
    }),
    signal,
  )
  let connection: Deno.TcpConn | Deno.TlsConn = plainConnection
  const closeOnAbort = () => connection.close()
  signal.addEventListener('abort', closeOnAbort, { once: true })
  try {
    if (url.protocol === 'https:') {
      connection = await withDeadline(
        Deno.startTls(plainConnection, {
          hostname: url.hostname.replace(/^\[|\]$/gu, ''),
        }),
        signal,
      )
    }
    const path = `${url.pathname || '/'}${url.search}`
    await writeAll(
      connection,
      new TextEncoder().encode(
        `GET ${path} HTTP/1.1\r\nHost: ${url.host}\r\nUser-Agent: atoyomin-link-title/1.0\r\nAccept: text/html\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n`,
      ),
      signal,
    )
    const bytes = await readResponse(connection, signal)
    return parseHttpResponse(bytes)
  } finally {
    signal.removeEventListener('abort', closeOnAbort)
    connection.close()
  }
}

export async function fetchTitle(
  input: string,
  network: ArticleNetwork = {},
): Promise<string | null> {
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    network.timeoutMs ?? requestTimeoutMs,
  )
  try {
    let url = new URL(input)
    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      if (
        !['http:', 'https:'].includes(url.protocol) || url.username ||
        url.password
      ) throw new Error('unsafe_url')
      const resolve = network.resolve ?? resolvePublicAddresses
      const request = network.request ?? requestPage
      const addresses = await withDeadline(
        resolve(url.hostname),
        controller.signal,
      )
      if (
        addresses.length === 0 ||
        addresses.some(({ address }) => !isPublicAddress(address))
      ) throw new Error('unsafe_dns_result')
      const response = await withDeadline(
        request(url, addresses[0], controller.signal),
        controller.signal,
      )
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location || redirects === maxRedirects) {
          throw new Error('redirect_limit')
        }
        url = new URL(location, url)
        continue
      }
      if (
        !response.ok ||
        !/text\/html/iu.test(response.headers.get('content-type') ?? '')
      ) return null
      const html = new TextDecoder().decode(await response.arrayBuffer())
      return titleFromHtml(html)
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}
