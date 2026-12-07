# Solana Token Check

[Try the live demo](https://solana-token-check.twinklingray3.chatgpt.site) · [64-second walkthrough](https://youtu.be/sA9bEgeEGps)

Check a Solana token address against the CoinGecko listing you meant to use. The check compares full mint addresses and reads both accounts at finalized commitment. The example uses Apple (Backpack Securities) and Apple (Securitize Tokenized Stock). CoinGecko shows AAPL on both listings, and the mints differ.

## Run locally

Use Node.js 22.15 or later with a network connection. The project has no dependencies to install.

```sh
npm test
npm start
```

If PowerShell blocks `npm.ps1`, run `npm.cmd test` and `npm.cmd start`.

Open [the browser preview](http://127.0.0.1:4272). Select **Try two AAPL listings** to check two real mints with the same ticker. Select **Try an exact match** to check the same listing and mint. You can also search by name or ticker and paste a Solana mint address or a token link from Solscan, Solana Explorer or Jupiter.

The local preview can query CoinGecko’s public endpoint. For authenticated access, copy .env.example to .env and set either COINGECKO_DEMO_API_KEY or COINGECKO_PRO_API_KEY. The API key stays in the server request header.

## How CoinGecko API is used

The Coins List endpoint supplies the intended token’s exact Solana mint and the displayed listings for the pasted address. The app uses that mapping for search and the identity comparison. The Coins Markets endpoint supplies the corresponding USD quotes and source timestamps. A missing quote leaves the identity check available. [CoinGecko Coins List](https://docs.coingecko.com/reference/coins-list) · [CoinGecko Coins Markets](https://docs.coingecko.com/reference/coins-markets)

## How Solana is used

The hosted browser calls getMultipleAccounts with finalized commitment and JSON-parsed data. It checks account presence, token program ownership, parsed mint type and initialization. The result displays the finalized slot and links to each account. The preview uses public Solana mints and performs read requests. [Solana getMultipleAccounts](https://solana.com/docs/rpc/http/getmultipleaccounts)

## Project scope

This is a new Consumer Apps project for checking asset identity before a swap. The app was built during the Dec. 1–15, 2026 judging window as a separate project for the Long Tail Consumer Apps track.

## Screenshots

**Two AAPL listings with different mint addresses**

![Same ticker with different Solana mints](docs/same-ticker.png)

**Exact match for the intended listing**

![Exact Solana mint match](docs/exact-match.png)
