import http from 'node:http'
import type { LookupFunction } from 'node:net'
import { once } from 'node:events'
import { expect, it } from 'vitest'
import { fetchLinkPreviewResource } from './link-preview-page-fetch'

it('refuses private redirect destinations before either transport can request them', async () => {
  const received: (string | undefined)[] = []
  const server = http.createServer((request, response) => {
    received.push(request.url)
    response.writeHead(302, { location: `http://127.0.0.1:${port}/private` }).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP listener')
  }
  const { port } = address
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) {
      callback(null, [{ address: '127.0.0.1', family: 4 }])
    } else {
      callback(null, '127.0.0.1', 4)
    }
  }
  const options = {
    kind: 'page' as const,
    mimeTypes: new Set(['text/html']),
    maxBytes: 1024,
    signal: AbortSignal.timeout(5_000),
    lookup
  }
  try {
    expect(await fetchLinkPreviewResource(`http://public.test:${port}/start`, options)).toBeNull()
    const fetched: string[] = []
    expect(
      await fetchLinkPreviewResource('https://public.test/start', {
        ...options,
        fetch: async (url) => {
          fetched.push(url)
          return new Response(null, {
            status: 302,
            headers: { location: 'http://127.0.0.1/private' }
          })
        }
      })
    ).toBeNull()
    expect(received).toEqual(['/start'])
    expect(fetched).toEqual(['https://public.test/start'])
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
