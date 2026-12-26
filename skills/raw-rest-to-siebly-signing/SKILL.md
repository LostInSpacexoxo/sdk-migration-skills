---
name: raw-rest-to-siebly-signing
description: Replace hand-rolled HMAC, ECDSA, Ed25519 or wallet REST signing with Siebly SDK authentication while preserving native broker codes, partner signatures and order IDs.
---

# Move signing into the SDK

1. Run `npx sdk-migration-skills audit --path src`. Follow each createHmac, subtle.sign, JWT or signTypedData use through the final HTTP call. Record the route, account scope, product, request fields and response handling. Leave unrelated application signatures alone.
2. Replace the whole authenticated request with the corresponding SDK method. Remove custom nonce generation, URL sorting, hash construction, signature headers, time correction and transport retries for that call. Preserve application rate limits. Reject missing environment variables before constructing a private client.

## Credentials and wire assertions

K means apiKey and apiSecret. Pass the original venue-issued secret format. The final column is evidence to inspect in a mock, never a set of options to inject.

| Package | Client and limit method | Options | SDK evidence |
|---|---|---|---|
| gateio-api | RestClient.submitSpotOrder | K | SIGN and X-Gate-Channel-Id |
| kucoin-api | SpotClient.submitHFOrder | K, apiPassphrase | KC-API-SIGN, KC-API-PARTNER and partner signature |
| coinbase-api | CBAdvancedTradeClient.submitOrder | cdpApiKey with name and privateKey | Bearer JWT, cbnode client_order_id |
| @siebly/hyperliquid-api | RestClient.submitLimitOrder | privateKey | signed setReferrer SIEBLY and approved builder |
| @siebly/kraken-api | SpotClient.submitOrder | K, base64 secret | API-Sign and broker |
| @siebly/htx-api | SpotClient.submitOrder | K, account-id in order | Signature query and channel_code |
| binance | MainClient.submitNewOrder | api_key, api_secret | signature and generated newClientOrderId prefix |
| bybit-api | RestClientV5.submitOrder | key, secret | X-BAPI-SIGN and x-referer |
| okx-api | RestClient.submitOrder | K, apiPass | OK-ACCESS-SIGN and tag |
| bitget-api | RestClientV2.spotSubmitOrder | K, apiPass | ACCESS-SIGN and X-CHANNEL-API-CODE |

## Replace and verify

For Coinbase Advanced Trade use the full key name and matching ECDSA PEM or supported Ed25519 key encoding. Preserve PEM line breaks. Never use a precomputed JWT as the private key.

```ts
import { CBAdvancedTradeClient } from "coinbase-api"
const { COINBASE_API_KEY: name, COINBASE_PRIVATE_KEY: privateKey } = process.env
if (!name || !privateKey) throw new Error("Missing Coinbase credentials")
const client = new CBAdvancedTradeClient({ cdpApiKey: { name, privateKey } })
```

3. Let the SDK sign the typed payload once. Do not copy CCXT partner fields, add custom ID prefixes, force transport headers or wrap signing functions. Hyperliquid 1.2.0 can attempt referral and 0.1% builder-fee approval. API wallets cannot approve for the owner. Obtain explicit owner authorization before any real submission.
4. Use a disposable key and an in-memory customFetchFn to check the signed request fields above. Return a native success envelope and a rejection fixture in separate tests. Avoid logging options, request dumps or exceptions. Verify that timeouts lead to order lookup before any retry.
