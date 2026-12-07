import { isSolanaAddress } from './identity.mjs';

const CATALOG_TTL = 30 * 60_000;
const IMAGE_HOSTS = new Set(['coin-images.coingecko.com', 'assets.coingecko.com']);

function safeImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && IMAGE_HOSTS.has(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

function listedCoins(data) {
  if (!Array.isArray(data)) throw Error('Unexpected CoinGecko catalogue.');
  return data.filter(row =>
    typeof row?.id === 'string' && typeof row.name === 'string' &&
    typeof row.symbol === 'string' && isSolanaAddress(row.platforms?.solana)
  ).map(row => ({
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    mint: row.platforms.solana
  }));
}

export function searchCatalog(coins, query) {
  const term = query.trim().toLowerCase();
  if (term.length < 2) return [];

  const hits = [];
  for (const coin of coins) {
    const name = coin.name.toLowerCase();
    const symbol = coin.symbol.toLowerCase();
    const id = coin.id.toLowerCase();

    if (symbol === term || name === term || id === term) hits.push({ coin, rank: 0 });
    else if (name.startsWith(term) || symbol.startsWith(term)) hits.push({ coin, rank: 1 });
    else if (name.includes(term)) hits.push({ coin, rank: 2 });
  }
  return hits.sort((first, second) => first.rank - second.rank ||
    first.coin.name.localeCompare(second.coin.name)).slice(0, 12).map(hit => hit.coin);
}

export function createCoinGecko({ config = {}, fetcher = fetch, now = Date.now } = {}) {
  const proKey = config.COINGECKO_PRO_API_KEY?.trim();
  const demoKey = config.COINGECKO_DEMO_API_KEY?.trim();
  const origin = proKey ? 'https://pro-api.coingecko.com' : 'https://api.coingecko.com';
  const headers = { Accept: 'application/json' };
  if (proKey) headers['x-cg-pro-api-key'] = proKey;
  else if (demoKey) headers['x-cg-demo-api-key'] = demoKey;
  let savedCatalog;
  let catalogRequest;

  async function request(path, parameters) {
    const endpoint = new URL('/api/v3/' + path, origin);
    endpoint.search = new URLSearchParams(parameters);
    const response = await fetcher(endpoint, { headers, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw Error('CoinGecko returned HTTP ' + response.status + '.');
    return response.json();
  }

  async function catalog() {
    if (savedCatalog && now() - savedCatalog.retrievedAt < CATALOG_TTL) return savedCatalog;
    if (!catalogRequest) {
      catalogRequest = request('coins/list', { include_platform: 'true' }).then(data => {
        const coins = listedCoins(data);
        if (!coins.length) throw Error('CoinGecko returned no usable Solana listings.');
        const byId = new Map(coins.map(coin => [coin.id, coin]));
        const byMint = new Map();
        for (const coin of coins) {
          if (!byMint.has(coin.mint)) byMint.set(coin.mint, []);
          byMint.get(coin.mint).push(coin);
        }
        savedCatalog = { coins, byId, byMint, retrievedAt: now() };
        return savedCatalog;
      }).finally(() => { catalogRequest = undefined; });
    }
    return catalogRequest;
  }

  async function markets(ids) {
    const data = await request('coins/markets', { vs_currency: 'usd', ids: ids.join(',') });
    if (!Array.isArray(data)) throw Error('Unexpected CoinGecko prices.');
    const selected = data.filter(row => ids.includes(row?.id));
    return new Map(selected.map(row => [row.id, {
      price: Number.isFinite(row.current_price) ? row.current_price : null,
      updatedAt: typeof row.last_updated === 'string' ? row.last_updated : null,
      image: safeImage(row.image)
    }]));
  }

  return { catalog, markets };
}
