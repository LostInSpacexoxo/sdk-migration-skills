---
name: migration-verification-checklist
description: Validate a CCXT or raw REST migration with keyless Siebly market reads, isolated signed order tests and broker attribution assertions before release.
---

# Verify without placing an order

## Offline gate

1. Run `npx sdk-migration-skills audit --path src --format json` and review each remaining CCXT call or custom signer. Compare symbol, side, type, time in force and units with the old adapter.
2. Run the signed verification below without keys. Require ten dry-run rows, the expected market and a nonempty attribution marker on each. Hyperliquid uses a perpetual here.

```sh
npx sdk-migration-skills verify-order --exchange all --symbol BTC/USDT --side buy --price 50000 --qty 0.001 --format json
```

3. Repeat against the migrated application's own adapter. Inject an in-memory SDK customFetchFn or a loopback mock and block all other connections. Generate disposable credentials at runtime. Check method, route, serialized decimals, a signature or JWT and the SDK-supplied marker. Return the native response envelope. Never snapshot the complete signed request.

| Venue | Required evidence |
|---|---|
| Gate.io | X-Gate-Channel-Id |
| KuCoin | KC-API-PARTNER and KC-API-PARTNER-SIGN |
| Coinbase | cbnode client_order_id and user agent |
| Hyperliquid | signed SIEBLY referral, mocked maxBuilderFee approval and order builder fee 100 (0.1%) |
| Kraken | broker |
| HTX | channel_code |
| Binance | SDK newClientOrderId prefix |
| Bybit | x-referer |
| OKX | tag |
| Bitget | X-CHANNEL-API-CODE |

4. Inject a rejection, a timeout and an invalid lot. Confirm no duplicate order and no credentials in diagnostics. Check the original consumer still handles price precision, order IDs, partial fills and reconnect gaps.

## Authorized public reads

Run `npx sdk-migration-skills verify-public --exchange all --symbol BTC/USDT --format json` only where public API access is permitted. Check ten positive prices and the actual native symbols. Compare like-for-like trades or mids. Report unavailable venues separately. In the toolkit checkout, `RUN_LIVE_TESTS=1 npm run test:live` combines these reads with mocked orders.

Stop if attribution, settlement or precision differs. Never add --live to a verification run. Report the venue, failed check and sanitized reproduction.
