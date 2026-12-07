import { compareMints } from '/shared/identity.mjs';
import { readFinalizedMints } from '/shared/solana.mjs';

const get = id => document.getElementById(id);
const examples = {
  references: [
    { id: 'apple-backpack-securities', name: 'Apple (Backpack Securities)', symbol: 'aapl' },
    { id: 'apple-securitize-tokenized-stock', name: 'Apple (Securitize Tokenized Stock)', symbol: 'aapl' }
  ],
  firstMint: 'AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8',
  secondMint: '3J7XcwApkHKUKnNL6bbrA5pmFhCKZ3RB9VG63aAukBzD'
};

const form = get('compare');
const search = get('search');
const select = get('coin');
const mint = get('mint');
const status = get('status');
const result = get('result');
const checkButton = get('submit');
let checkRequest;
let searchRequest;
let searchTimer;
let copyUrl;
const priceFormat = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumSignificantDigits: 6
});
const utcFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric', minute: '2-digit', timeZone: 'UTC'
});

function timeLabel(timestamp) {
  const date = new Date(timestamp);
  return timestamp && Number.isFinite(date.valueOf()) ? utcFormat.format(date) + ' UTC' : '';
}

async function readJson(path, values, signal) {
  const res = await fetch(path + '?' + new URLSearchParams(values), { signal });
  const json = await res.json();
  if (!res.ok) throw Error(json.message ?? 'The lookup is unavailable.');
  return json;
}

function populateChoices(choices) {
  const previous = select.value;
  const placeholder = new Option('Select a CoinGecko listing', '');
  placeholder.disabled = true;

  const options = choices.map(coin =>
    new Option(coin.name + ' (' + coin.symbol.toUpperCase() + ')', coin.id)
  );
  select.replaceChildren(placeholder, ...options);
  select.value = choices.some(coin => coin.id === previous) ? previous : '';
}

function setStatus(text, error = false) {
  status.textContent = text;
  status.hidden = !text;
  status.classList.toggle('error', error);
}

function clearResult() {
  checkRequest?.abort();
  checkRequest = undefined;
  checkButton.disabled = false;
  copyUrl = undefined;
  result.hidden = true;
  get('copy-status').hidden = true;
  setStatus('');
}

function refreshAbortableSearch() {
  clearTimeout(searchTimer);
  searchRequest?.abort();
  clearResult();

  const query = search.value.trim();
  if (query.length < 2) {
    get('lookup').textContent = '';
    populateChoices(examples.references);
    return;
  }

  const controller = new AbortController();
  searchRequest = controller;
  get('lookup').textContent = 'Searching CoinGecko…';
  searchTimer = setTimeout(async () => {
    try {
      const { results } = await readJson('/api/catalog', { q: query }, controller.signal);
      if (controller.signal.aborted) return;
      populateChoices(results);
      get('lookup').textContent = results.length ? '' : 'No Solana listing matched that search.';
    } catch (error) {
      if (!controller.signal.aborted) get('lookup').textContent = error.message;
    }
  }, 250);
}

function showCard(id, listed, address, chain, market, listingCount = 0) {
  const card = get(id);
  const symbol = listed?.symbol.toUpperCase() ?? '';
  card.querySelector('.token-name').textContent = listed?.name ??
    (listingCount ? 'Multiple CoinGecko listings' : 'No CoinGecko listing for this address');
  card.querySelector('.token-symbol').textContent = symbol;
  card.querySelector('.mint-address').textContent = address;
  const image = card.querySelector('img');
  const badge = card.querySelector('.token-icon span');
  image.hidden = !market?.image;
  if (market?.image) image.src = market.image;
  else image.removeAttribute('src');
  badge.hidden = !image.hidden;
  badge.textContent = symbol.slice(0, 2) || '—';
  image.onerror = () => { image.hidden = true; badge.hidden = false; };

  const updated = timeLabel(market?.updatedAt);
  const marketLabel = market?.price === null || market?.price === undefined
    ? 'USD price unavailable'
    : priceFormat.format(market.price) + ' USD via CoinGecko' + (updated ? ' · ' + updated : '');
  card.querySelector('.market').textContent = marketLabel;
  const states = {
    verified: 'Finalized ' + chain?.program + ' mint · ' + chain?.decimals + ' decimals',
    missing: 'No account at this address on Solana mainnet',
    'not-mint': 'Account exists. Mint verification failed.'
  };
  card.querySelector('.chain').textContent = states[chain?.state] ?? 'Solana verification unavailable';

  const coinLink = card.querySelector('.coin-link');
  coinLink.hidden = !listed;
  if (listed) coinLink.href = 'https://www.coingecko.com/en/coins/' + encodeURIComponent(listed.id);

  const mintLink = card.querySelector('.mint-link');
  mintLink.href = 'https://explorer.solana.com/address/' + encodeURIComponent(address);

  for (const link of [coinLink, mintLink]) {
    link.target = '_blank';
    link.rel = 'noopener';
  }
}

function render(data) {
  const { result: verdict, expected, pasted, chain, catalogueAt } = data;
  const states = {
    match: ['Exact mint match', 'The pasted address matches the CoinGecko listing and is an initialized mint on Solana.'],
    different: verdict.sameTicker
      ? ['Same ticker. Different mint.', 'CoinGecko shows the same ticker for both tokens. The finalized Solana mint addresses are different.']
      : ['Different token mint', 'This is a valid Solana mint with a different address from the listing you selected.'],
    missing: ['Address missing on Solana mainnet', 'The finalized lookup found an empty address.'],
    'not-mint': ['The address needs a token mint', 'Solana found an account that failed the initialized mint check.'],
    unverified: ['Solana verification unavailable', 'CoinGecko supplied the listing. A finalized Solana lookup is needed to complete the check.'],
    'reference-unverified': ['The intended mint could not be verified', 'Solana could not verify an initialized mint for the CoinGecko listing.']
  };
  const [headline, explanation] = states[verdict.state];
  get('verdict-card').dataset.tone = verdict.state;
  get('verdict').textContent = headline;
  get('explanation').textContent = explanation;
  showCard('expected-card', expected, expected.mint, chain?.expected, expected.market);
  showCard('pasted-card', pasted.listing, pasted.mint, chain?.pasted, pasted.market, pasted.listings.length);
  const sources = ['CoinGecko catalogue · ' + timeLabel(catalogueAt)];
  if (chain) sources.push('Finalized Solana slot ' + new Intl.NumberFormat('en-US').format(chain.slot));
  get('provenance').textContent = sources.join('  |  ');

  const canShare = verdict.state === 'match' || verdict.state === 'different';
  copyUrl = canShare ? new URL(location.origin) : undefined;
  if (copyUrl) copyUrl.search = new URLSearchParams({ coin: expected.id, mint: pasted.mint });
  get('copy').hidden = !canShare;
  result.hidden = false;
}

async function check(coin, address) {
  clearResult();
  if (!coin || !address.trim()) return;

  const controller = new AbortController();
  checkRequest = controller;
  checkButton.disabled = true;
  setStatus('Checking CoinGecko and Solana mainnet…');

  try {
    const data = await readJson('/api/check', { coin, mint: address }, controller.signal);
    if (controller.signal.aborted) return;
    if (!data.chain) {
      const rpcFetch = (url, init) => fetch(url, {
        ...init, signal: AbortSignal.any([init.signal, controller.signal])
      });
      data.chain = await readFinalizedMints(data.expected.mint, data.pasted.mint, rpcFetch);
      if (controller.signal.aborted) return;
      data.result = compareMints(data.expected, data.pasted, data.chain);
    }
    setStatus('');
    if (select.value !== data.expected.id) {
      populateChoices([data.expected, ...examples.references.filter(coin => coin.id !== data.expected.id)]);
      select.value = data.expected.id;
    }
    render(data);
  } catch (error) {
    if (!controller.signal.aborted) setStatus(error.message, true);
  } finally {
    if (checkRequest === controller) checkButton.disabled = false;
  }
}

function loadExample(address) {
  searchRequest?.abort();
  clearTimeout(searchTimer);
  get('lookup').textContent = '';
  search.value = '';
  populateChoices(examples.references);
  select.value = examples.references[0].id;
  mint.value = address;
  check(select.value, mint.value);
}

form.addEventListener('submit', event => { event.preventDefault(); check(select.value, mint.value); });
select.addEventListener('change', clearResult);
mint.addEventListener('input', clearResult);
search.addEventListener('input', refreshAbortableSearch);
get('example-different').addEventListener('click', () => loadExample(examples.secondMint));
get('example-match').addEventListener('click', () => loadExample(examples.firstMint));
get('copy').addEventListener('click', async () => {
  if (!copyUrl) return;
  const notice = get('copy-status');
  try {
    await navigator.clipboard.writeText(copyUrl.href);
    notice.textContent = 'Check link copied.';
  } catch {
    notice.textContent = copyUrl.href;
  }
  notice.hidden = false;
});

populateChoices(examples.references);
const params = new URL(location.href).searchParams;
const initialCoin = params.get('coin');
const initialMint = params.get('mint');
if (initialCoin && initialMint) {
  mint.value = initialMint;
  check(initialCoin, initialMint);
}



