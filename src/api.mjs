import { compareMints, parseTokenInput } from './identity.mjs';
import { createCoinGecko, searchCatalog } from './coingecko.mjs';
import { readFinalizedMints } from './solana.mjs';

function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store' }
  });
}

export function createApi({ config = {}, fetcher = fetch, now = Date.now, verifyOnServer = true } = {}) {
  const gecko = createCoinGecko({ config, fetcher, now });

  return async function handle(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json({ message: 'Use a GET request.' }, 405);
    if (url.pathname !== '/api/catalog' && url.pathname !== '/api/check') {
      return json({ message: 'This route does not exist.' }, 404);
    }

    if (url.pathname === '/api/catalog') {
      const query = url.searchParams.get('q')?.trim() ?? '';
      if (query.length < 2) return json({ results: [] });
      if (query.length > 80) return json({ message: 'Enter a shorter search.' }, 400);

      try {
        const { coins, retrievedAt } = await gecko.catalog();
        return json({ results: searchCatalog(coins, query), retrievedAt });
      } catch {
        return json({ message: 'CoinGecko’s Solana catalogue is unavailable. Try again shortly.' }, 503);
      }
    }

    const coinId = url.searchParams.get('coin') ?? '';
    const pastedMint = parseTokenInput(url.searchParams.get('mint'));
    if (!/^[a-z0-9][a-z0-9-]{0,127}$/i.test(coinId)) {
      return json({ message: 'Choose an intended token from CoinGecko first.' }, 400);
    }
    if (!pastedMint) {
      return json({ message: 'Paste a Solana mint address or a supported mainnet token link.' }, 400);
    }

    let catalogue;
    try {
      catalogue = await gecko.catalog();
    } catch {
      return json({ message: 'CoinGecko’s Solana catalogue is unavailable. Try again shortly.' }, 503);
    }

    const expected = catalogue.byId.get(coinId);
    if (!expected) return json({ message: 'CoinGecko has no usable Solana mint for that listing.' }, 404);

    const listings = catalogue.byMint.get(pastedMint) ?? [];
    const selected = expected.mint === pastedMint ? expected : listings.length === 1 ? listings[0] : null;
    const ids = [...new Set([expected.id, selected?.id].filter(Boolean))];
    const [chain, markets] = await Promise.all([
      verifyOnServer ? readFinalizedMints(expected.mint, pastedMint, fetcher) : null,
      gecko.markets(ids).catch(() => new Map())
    ]);

    return json({
      result: compareMints(expected, { mint: pastedMint, listings }, chain),
      expected: { ...expected, market: markets.get(expected.id) ?? null },
      pasted: {
        mint: pastedMint,
        listings,
        listing: selected,
        market: selected ? markets.get(selected.id) ?? null : null
      },
      chain,
      catalogueAt: new Date(catalogue.retrievedAt).toISOString()
    });
  };
}


