import { readFile } from 'node:fs/promises';

const sources = [
  ['/', '../web/index.html', 'text/html; charset=utf-8'],
  ['/style.css', '../web/style.css', 'text/css; charset=utf-8'],
  ['/app.js', '../web/app.js', 'text/javascript; charset=utf-8'],
  ['/shared/identity.mjs', '../src/identity.mjs', 'text/javascript; charset=utf-8'],
  ['/shared/solana.mjs', '../src/solana.mjs', 'text/javascript; charset=utf-8']
];

export const contentPolicy = "default-src 'self'; connect-src 'self' https://api.mainnet-beta.solana.com https://solana-rpc.publicnode.com; img-src 'self' https://coin-images.coingecko.com https://assets.coingecko.com; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export async function loadAssets() {
  return Object.fromEntries(await Promise.all(sources.map(async ([route, file, type]) => [
    route, { payload: await readFile(new URL(file, import.meta.url), 'utf8'), type }
  ])));
}
