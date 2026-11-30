import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import worker from './worker.js';

const host = '127.0.0.1';
const port = 17853;
const route = '/api/parse-social-note';
const localOrigin = 'http://' + host + ':' + port;
const maxConcurrentRequests = 4;
let activeRequests = 0;

const server = createServer({ headersTimeout: 5_000, requestTimeout: 10_000 }, async (request, response) => {
  if (request.method !== 'POST' || request.url !== route) {
    response.writeHead(404).end();
    return;
  }
  if (request.headers.host !== host + ':' + port ||
    request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    response.writeHead(400).end();
    return;
  }
  if (activeRequests >= maxConcurrentRequests) {
    response.writeHead(503, { 'Retry-After': '3' }).end();
    return;
  }

  activeRequests++;
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  try {
    const result = await worker.fetch(new Request(localOrigin + route, {
      method: 'POST',
      headers: { Origin: localOrigin, 'Content-Type': 'application/json' },
      body: Readable.toWeb(request),
      duplex: 'half',
      signal: controller.signal,
    }), {});
    response.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body), response);
    else response.end();
  } catch {
    if (!response.headersSent) response.writeHead(502).end();
    else response.destroy();
  } finally {
    activeRequests--;
  }
});

server.listen(port, host, () => {
  console.log('ColorMemo domestic note relay listening on ' + localOrigin);
});
