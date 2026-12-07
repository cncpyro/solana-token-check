import { inspectMint } from './identity.mjs';

const MAINNET_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com'
];

export async function readFinalizedMints(expected, pasted, fetcher = fetch) {
  const addresses = [...new Set([expected, pasted])];
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'getMultipleAccounts',
    params: [addresses, { encoding: 'jsonParsed', commitment: 'finalized' }]
  });

  for (const endpoint of MAINNET_RPCS) {
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(6500)
      });
      if (!response.ok) continue;

      const packet = await response.json();
      const { context, value } = packet?.result ?? {};
      if (!Number.isSafeInteger(context?.slot) || !Array.isArray(value) ||
          value.length !== addresses.length) continue;

      const inspected = new Map(addresses.map((address, index) => [address, inspectMint(value[index])]));
      return {
        slot: context.slot,
        commitment: 'finalized',
        expected: inspected.get(expected),
        pasted: inspected.get(pasted)
      };
    } catch {
      continue;
    }
  }
  return null;
}
