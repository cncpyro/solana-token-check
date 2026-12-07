import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api.mjs';
import { inspectMint, isSolanaAddress, parseTokenInput } from '../src/identity.mjs';
import { readFinalizedMints } from '../src/solana.mjs';

const first = 'AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8';
const second = '3J7XcwApkHKUKnNL6bbrA5pmFhCKZ3RB9VG63aAukBzD';
const truncated = 'AMD8XwJXgQ9WV45Wyj9yFLejxzf2J6VM1PJY8bJEES';
const tokenProgram = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const systemProgram = '11111111111111111111111111111111';

function mintAccount() {
  return {
    owner: tokenProgram,
    executable: false,
    data: { parsed: { type: 'mint', info: { isInitialized: true, decimals: 6 } } }
  };
}

test('checks the actual public-key width before treating a string as a Solana address', () => {
  assert.equal(isSolanaAddress(first), true);
  assert.equal(isSolanaAddress(second), true);
  assert.equal(isSolanaAddress(systemProgram), true);
  assert.equal(isSolanaAddress(truncated), false);
  assert.equal(isSolanaAddress(first + 'X'), false);
  assert.equal(isSolanaAddress('0'.repeat(32)), false);
});

test('extracts the address from supported mainnet links only', () => {
  assert.equal(parseTokenInput(first), first);
  assert.equal(parseTokenInput('https://solscan.io/token/' + first), first);
  assert.equal(parseTokenInput('https://jup.ag/tokens/' + second), second);
  assert.equal(parseTokenInput('https://explorer.solana.com/address/' + first + '?cluster=devnet'), null);
  assert.equal(parseTokenInput('https://example.com/token/' + first), null);
});

test('requires an initialized account parsed as a mint under a token program', () => {
  assert.deepEqual(inspectMint(mintAccount()), { state: 'verified', program: 'SPL Token', decimals: 6 });
  assert.equal(inspectMint(null).state, 'missing');
  assert.equal(inspectMint({ ...mintAccount(), owner: systemProgram }).state, 'not-mint');
  assert.equal(inspectMint({ ...mintAccount(), data: { parsed: { type: 'account' } } }).state, 'not-mint');
});

test('uses the next RPC when a response lacks a finalized slot and deduplicates the exact-match lookup', async () => {
  let calls = 0;
  const chain = await readFinalizedMints(first, first, async (_endpoint, init) => {
    calls++;
    const request = JSON.parse(init.body);
    assert.deepEqual(request.params, [[first], { encoding: 'jsonParsed', commitment: 'finalized' }]);
    return calls === 1 ? Response.json({ result: { value: [mintAccount()] } }) :
      Response.json({ result: { context: { slot: 42 }, value: [mintAccount()] } });
  });
  assert.equal(calls, 2);
  assert.equal(chain.slot, 42);
  assert.equal(chain.expected.state, 'verified');
  assert.equal(chain.pasted.state, 'verified');
});

function setup({ chainAvailable = true, marketAvailable = true } = {}) {
  let catalogueReads = 0;
  const data = [
    { id: 'apple-a', name: 'Apple (A)', symbol: 'aapl', platforms: { solana: first } },
    { id: 'apple-b', name: 'Apple (B)', symbol: 'aapl', platforms: { solana: second } },
    { id: 'wrong-size', name: 'Unused', symbol: 'aapl', platforms: { solana: truncated } }
  ];
  const api = createApi({
    fetcher: async (address, init) => {
      const url = new URL(address);
      if (url.pathname === '/api/v3/coins/list') {
        catalogueReads++;
        return Response.json(data);
      }
      if (url.pathname === '/api/v3/coins/markets') {
        return marketAvailable ? Response.json([{ id: 'apple-a', current_price: 100 }]) :
          new Response(null, { status: 429 });
      }
      if (!chainAvailable) return new Response(null, { status: 503 });
      const [addresses] = JSON.parse(init.body).params;
      const value = addresses.map(address => address === systemProgram ? null : mintAccount());
      return Response.json({ result: { context: { slot: 420 }, value } });
    }
  });
  const request = (route, values) => api(new Request('http://localhost' + route + '?' + new URLSearchParams(values)));
  return { request, countCatalogues: () => catalogueReads };
}

test('the search returns both same-ticker listings and shares a single catalogue load', async () => {
  const { request, countCatalogues } = setup();
  const responses = await Promise.all([request('/api/catalog', { q: 'AAPL' }), request('/api/catalog', { q: 'Apple' })]);
  for (const response of responses) {
    const payload = await response.json();
    assert.deepEqual(payload.results.map(coin => coin.id), ['apple-a', 'apple-b']);
  }
  assert.equal(countCatalogues(), 1);
});

test('a same-ticker mint mismatch stays distinct from an exact match', async () => {
  const { request } = setup();

  const different = await (await request('/api/check', { coin: 'apple-a', mint: second })).json();
  assert.deepEqual(different.result, { state: 'different', sameAddress: false, sameTicker: true });
  assert.equal(different.pasted.listing.id, 'apple-b');
  assert.equal(different.chain.pasted.state, 'verified');

  const exact = await (await request('/api/check', { coin: 'apple-a', mint: first })).json();
  assert.deepEqual(exact.result, { state: 'match', sameAddress: true, sameTicker: false });

  const missing = await (await request('/api/check', { coin: 'apple-a', mint: systemProgram })).json();
  assert.equal(missing.result.state, 'missing');
});

test('an RPC outage leaves a catalogue match unverified and a market outage leaves chain evidence available', async () => {
  const unavailable = setup({ chainAvailable: false });
  const partial = await (await unavailable.request('/api/check', { coin: 'apple-a', mint: first })).json();
  assert.equal(partial.result.state, 'unverified');
  assert.equal(partial.result.sameAddress, true);
  assert.equal(partial.chain, null);

  const limits = setup({ marketAvailable: false });
  const checked = await (await limits.request('/api/check', { coin: 'apple-a', mint: first })).json();
  assert.equal(checked.result.state, 'match');
  assert.equal(checked.expected.market, null);
});
