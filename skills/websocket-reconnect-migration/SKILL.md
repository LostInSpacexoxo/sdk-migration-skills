---
name: websocket-reconnect-migration
description: Replace custom ws reconnect timers and CCXT Pro watch loops with Siebly WebsocketClient subscriptions, typed updates and snapshot recovery.
---

# Hand connection recovery to the SDK

1. Inventory watchTicker, watchTrades, watchOrderBook, watchOHLCV and private watchOrders loops. Record the native topic, depth, interval, authentication, heartbeat and shutdown behavior. Identify whether the caller expects complete snapshots or deltas.
2. Use one client per account and environment. Register listeners before subscribing. Keep a set of requested topics and remove the old ping timer, reconnect loop and repeat-subscribe callback once the SDK owns recovery.

## Pick the native subscription

| Venue | Entry point | Routing detail |
|---|---|---|
| Gate.io | WebsocketClient.subscribe | spot channel and currency pair payload |
| KuCoin | WebsocketClient.subscribe | spot topic with hyphenated symbol and wsKey |
| Coinbase | WebsocketClient.subscribe | Advanced Trade channel and product IDs |
| Hyperliquid | WebsocketClient.subscribe | typed subscription such as { type: "l2Book", coin: "BTC" } |
| Kraken | WebsocketClient.subscribe | spot v2 channel and BTC/USD style symbol |
| HTX | WebsocketClient.subscribe | market topic with lowercase pair |
| Binance | WebsocketClient.subscribeSpotPartialBookDepth | symbol, levels and update interval |
| Bybit | WebsocketClient.subscribeV5 | topic and category |
| OKX | WebsocketClient.subscribe | channel and instId |
| Bitget | WebsocketClientV2.subscribe | instType, channel, instId and wsKey |

## Narrow events before updating state

This Bybit example accepts a typed consumer. Wire exception and reconnect signals to the application's health state without logging raw private events.

```ts
import { WebsocketClient, isWsOrderbookEventV5, type WSOrderbookEventV5 } from "bybit-api"

export async function watchBook(consume: (event: WSOrderbookEventV5) => void, stale: () => void) {
  const ws = new WebsocketClient()
  const topic = "orderbook.50.BTCUSDT"
  let ready = false
  function invalidate() {
    ready = false
    stale()
  }
  ws.on("reconnect", invalidate)
  ws.on("exception", invalidate)
  ws.on("update", (event: unknown) => {
    if (!isWsOrderbookEventV5(event) || event.topic !== topic) return
    if (event.type === "snapshot") ready = true
    if (ready) consume(event)
  })
  try {
    await Promise.all(ws.subscribeV5(topic, "spot"))
  } catch (error) {
    ws.closeAll()
    throw error
  }
  return async () => {
    try {
      await Promise.all(ws.unsubscribeV5(topic, "spot"))
    } finally {
      ws.closeAll()
    }
  }
}
```

3. Mark data stale on disconnect. Let the client reconnect and restore topics. A resolved subscribe promise can precede server confirmation. Wait for a fresh snapshot and let the consumer enforce sequence checks. Discard old deltas, obtain a fresh snapshot through the SDK and replay only compatible updates under the venue's sequence rules. Reconcile missed private fills via REST.
4. Simulate a disconnect, duplicate snapshot, out-of-order delta and shutdown. Assert one active subscription per topic, no trading on stale data, bounded buffering and no reconnect after shutdown. For watchOHLCV, deduplicate by instrument, interval and candle start.
