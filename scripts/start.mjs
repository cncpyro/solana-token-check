import { createServer } from 'node:http';
import { contentPolicy, loadAssets } from './assets.mjs';
import { createApi } from '../src/api.mjs';

const port = 4272;
const origin = 'http://127.0.0.1:' + port;
const api = createApi({ config: process.env });
const assets = await loadAssets();

createServer(async (request, response) => {
  try {
    if (!request.url?.startsWith('/') || request.url.startsWith('//')) {
      response.writeHead(400).end('Invalid request.');
      return;
    }

    const address = new URL(request.url, origin);
    if (address.pathname.startsWith('/api/')) {
      const result = await api(new Request(address, { method: request.method }));
      response.writeHead(result.status, { ...Object.fromEntries(result.headers), 'X-Content-Type-Options': 'nosniff' });
      response.end(await result.text());
      return;
    }

    const asset = Object.hasOwn(assets, address.pathname) ? assets[address.pathname] : undefined;
    if (!asset || request.method !== 'GET') {
      response.writeHead(404).end('This page does not exist.');
      return;
    }
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Security-Policy': contentPolicy,
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(asset.payload);
  } catch {
    if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('The preview could not complete this request.');
  }
}).listen(port, '127.0.0.1', () => process.stdout.write('Solana Token Check is at ' + origin + '\n'));



