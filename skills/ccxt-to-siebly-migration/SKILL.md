---
name: ccxt-to-siebly-migration
description: Port CCXT and CCXT Pro market reads, limit orders, cancellations and watch calls to native Siebly TypeScript clients across ten exchanges.
---

# Migrate one CCXT adapter at a time

1. Run `npx sdk-migration-skills audit --path src --format json`. Trace aliases and dynamic exchange constructors manually. Record the CCXT defaultType, settlement currency, sandbox setting, account, timeouts and rate limits. Keep the existing application interface while replacing its implementation.
2. Install the package in the table. Start with a keyless client. These rows cover spot except Hyperliquid perpetuals. For derivatives, select the venue's derivatives client or category and recheck contract units before proceeding.

## Method map

| Package and REST client | fetchTicker | fetchOrderBook | fetchOHLCV | createOrder (limit) | cancelOrder |
|---|---|---|---|---|---|
| gateio-api RestClient | getSpotTicker | getSpotOrderBook | getSpotCandles | submitSpotOrder | cancelSpotOrder |
| kucoin-api SpotClient | getTicker | getOrderBookLevel20 | getKlines | submitHFOrder | cancelHFOrder |
| coinbase-api CBAdvancedTradeClient | getPublicProduct | getPublicProductBook | getPublicProductCandles | submitOrder | cancelOrders |
| @siebly/hyperliquid-api RestClient | getAllMids | getOrderBook | getCandles | submitLimitOrder | cancelOrders |
| @siebly/kraken-api SpotClient | getTicker | getOrderBook | getCandles | submitOrder | cancelOrder |
| @siebly/htx-api SpotClient | getTicker | getMarketDepth | getKlines | submitOrder | cancelOrderById |
| binance MainClient | getSymbolPriceTicker | getOrderBook | getKlines | submitNewOrder | cancelOrder |
| bybit-api RestClientV5 | getTickers | getOrderbook | getKline | submitOrder | cancelOrder |
| okx-api RestClient | getTicker | getOrderBook | getCandles | submitOrder | cancelOrder |
| bitget-api RestClientV2 | getSpotTicker | getSpotOrderBookDepth | getSpotCandles | spotSubmitOrder | spotCancelOrder |

## Symbol, auth and watch* map

For BTC/USDT use these request fields. K means apiKey and apiSecret, both read from the environment. Public reads need neither. Use WebsocketClient unless indicated.

| Venue | Symbol field | Private options | watchTicker / watchOrderBook / watchOHLCV entry |
|---|---|---|---|
| Gate.io | currency_pair BTC_USDT | K | subscribe |
| KuCoin | symbol BTC-USDT | K, apiPassphrase | subscribe |
| Coinbase | product_id BTC-USDT | cdpApiKey with name and privateKey | subscribe |
| Hyperliquid | coin BTC for mids lookup, symbol BTC for orders | privateKey | subscribe |
| Kraken | pair XBTUSDT | K | subscribe |
| HTX | symbol btcusdt | K, account-id on orders | subscribe |
| Binance | symbol BTCUSDT | api_key, api_secret | subscribeSpotSymbol24hrTicker / subscribeSpotPartialBookDepth / subscribeSpotKline |
| Bybit | symbol BTCUSDT, category spot | key, secret | subscribeV5 |
| OKX | instId BTC-USDT | K, apiPass | subscribe |
| Bitget | symbol BTCUSDT | K, apiPass | WebsocketClientV2.subscribe |

## Preserve behavior

3. Replace each positional call with the typed request object. For example, replace the last-price part of `fetchTicker('BTC/USDT')` with this keyless call.

```ts
import { RestClientV5 } from "bybit-api"
const response = await new RestClientV5().getTickers({ category: "spot", symbol: "BTCUSDT" })
const last = response.result?.list[0]?.lastPrice
if (response.retCode !== 0 || !last) throw new Error("Missing ticker")
```

4. Map native data back into the caller's shape. A mid differs from a last trade. Fetch trades if the strategy needs executions. Check both book sides, depth limits, seconds versus milliseconds, candle order, volume units, closed bars and pagination boundaries with recorded fixtures.
5. For limit orders translate side casing, GTC, base size and price strings. Keep SDK-generated IDs and attribution. Store returned exchange IDs. Pass KuCoin both symbol and orderId and Coinbase an order_ids array. Check per-order failures and reconcile cancellation against fills. Never dual-write a comparison order.
6. Replace watch loops with one subscription per topic. Use typed event guards, close subscriptions on shutdown and rebuild books on sequence gaps. Run `npx sdk-migration-skills verify-order --exchange all --symbol BTC/USDT --side buy --price 50000 --qty 0.001` and test the application's adapter separately before removing CCXT.
