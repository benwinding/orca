import http from 'node:http'
import type { LookupFunction } from 'node:net'
import { once } from 'node:events'
import { expect, it } from 'vitest'
import { fetchLinkPreviewResource } from './link-preview-page-fetch'

it('sends URL-scoped cookies on same-origin hops but never to redirected or embedded origins', async () => {
  const received: {
    host: string | undefined
    path: string | undefined
    cookie: string | undefined
  }[] = []
  const server = http.createServer((request, response) => {
    received.push({ host: request.headers.host, path: request.url, cookie: request.headers.cookie })
    if (request.url === '/start') {
      response.writeHead(302, { location: '/private/page' }).end()
    } else if (request.url === '/private/page') {
      response.writeHead(302, { location: `http://other.test:${port}/end` }).end()
    } else {
      response
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<head><title>Done</title></head>')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP listener')
  }
  const { port } = address
  const origin = `http://signed-in.test:${port}`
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
    lookup,
    credentials: {
      origin,
      getCookieHeader: async (url: string) =>
        new URL(url).pathname.startsWith('/private/')
          ? 'session=secret; path-cookie=private'
          : 'session=secret'
    }
  }
  try {
    const page = await fetchLinkPreviewResource(`${origin}/start`, options)
    expect(page?.body.toString()).toBe('<head><title>Done</title></head>')
    await fetchLinkPreviewResource(`http://other.test:${port}/image`, options)
    expect(received).toEqual([
      { host: `signed-in.test:${port}`, path: '/start', cookie: 'session=secret' },
      {
        host: `signed-in.test:${port}`,
        path: '/private/page',
        cookie: 'session=secret; path-cookie=private'
      },
      { host: `other.test:${port}`, path: '/end', cookie: undefined },
      { host: `other.test:${port}`, path: '/image', cookie: undefined }
    ])
    received.length = 0
    await expect(
      fetchLinkPreviewResource(`${origin}/start`, {
        ...options,
        beforeRequest: async (url) => {
          if (new URL(url).pathname === '/private/page') {
            throw new Error('Proxy route required')
          }
        }
      })
    ).rejects.toThrow('Proxy route required')
    expect(received).toEqual([
      { host: `signed-in.test:${port}`, path: '/start', cookie: 'session=secret' }
    ])
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
