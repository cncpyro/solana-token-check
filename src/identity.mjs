const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const TOKEN_PROGRAMS = new Map([
  ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'SPL Token'],
  ['TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', 'Token-2022']
]);
const MAINNET_LINKS = new Map([
  ['solscan.io', /^\/token\/([^/]+)\/?$/],
  ['explorer.solana.com', /^\/address\/([^/]+)\/?$/],
  ['jup.ag', /^\/tokens\/([^/]+)\/?$/]
]);

export function isSolanaAddress(input) {
  if (typeof input !== 'string' || input.length < 32 || input.length > 44) return false;

  let value = 0n;
  for (const char of input) {
    const digit = ALPHABET.indexOf(char);
    if (digit === -1) return false;
    value = value * 58n + BigInt(digit);
  }
  const leadingZeroBytes = input.match(/^1*/)[0].length;
  const valueBytes = value === 0n ? 0 : Math.ceil(value.toString(16).length / 2);
  return leadingZeroBytes + valueBytes === 32;
}

export function parseTokenInput(input) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (isSolanaAddress(text)) return text;
  if (text.length > 512) return null;

  try {
    const url = new URL(text);
    const path = MAINNET_LINKS.get(url.hostname);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !path) return null;

    const cluster = url.searchParams.get('cluster');
    if (cluster !== null && cluster !== 'mainnet' && cluster !== 'mainnet-beta') return null;

    const address = url.pathname.match(path)?.[1];
    return isSolanaAddress(address) ? address : null;
  } catch {
    return null;
  }
}

export function inspectMint(account) {
  if (account === null) return { state: 'missing' };

  const program = TOKEN_PROGRAMS.get(account?.owner);
  const parsed = account?.data?.parsed;
  const info = parsed?.info;
  if (!program || parsed?.type !== 'mint' || info?.isInitialized !== true ||
      account.executable !== false || !Number.isInteger(info?.decimals) ||
      info.decimals < 0 || info.decimals > 255) {
    return { state: 'not-mint' };
  }

  return { state: 'verified', program, decimals: info.decimals };
}

export function compareMints(expected, pasted, chain) {
  const sameAddress = expected.mint === pasted.mint;
  const sameTicker = !sameAddress && pasted.listings.some(listing =>
    listing.symbol.toUpperCase() === expected.symbol.toUpperCase()
  );

  if (!chain) return { state: 'unverified', sameAddress, sameTicker };
  if (chain.expected.state !== 'verified') return { state: 'reference-unverified', sameAddress, sameTicker };
  if (chain.pasted.state !== 'verified') return { state: chain.pasted.state, sameAddress, sameTicker };

  return { state: sameAddress ? 'match' : 'different', sameAddress, sameTicker };
}
