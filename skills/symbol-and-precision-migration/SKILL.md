---
name: symbol-and-precision-migration
description: Translate CCXT spot and linear perpetual symbols, tick sizes, lot steps and contract units into native Siebly SDK order fields.
---

# Resolve the market first

Run `npx sdk-migration-skills map-symbol --symbol BTC/USDT:USDT --format json`. A colon denotes settlement. Preserve base, quote, settlement, expiry and contract type separately. Stop on inverse contracts, dated futures, leveraged tokens or ambiguous aliases until the venue instrument is identified.

## BTC examples and spot precision sources

Treat the table as candidates. Confirm trading status and actual increments with the installed SDK. The last column lists price then quantity. For fields marked digits, compute ten to the negative field value.

| Venue | BTC/USDT | BTC/USDT:USDT candidate | SDK metadata and fields |
|---|---|---|---|
| Gate.io | BTC_USDT | BTC_USDT on futures | getSpotCurrencyPair precision, amount_precision (digits) |
| KuCoin | BTC-USDT | XBTUSDTM | getSymbol priceIncrement, baseIncrement |
| Coinbase | BTC-USDT | BTC-PERP-INTX (Advanced Trade) | getPublicProduct price_increment, base_increment |
| Hyperliquid | UBTC/USDC candidate | BTC | getSpotMetadata tokens and universe, getPerpMetadata szDecimals for perps |
| Kraken | XBTUSDT | PF_XBTUSD | getAssetPairs tick_size, lot_decimals (quantity digits) |
| HTX | btcusdt | BTC-USDT | getMarketSymbolsSettings pp, ap (digits) |
| Binance | BTCUSDT | BTCUSDT on USD-M | getExchangeInfo PRICE_FILTER.tickSize, LOT_SIZE.stepSize |
| Bybit | BTCUSDT | BTCUSDT linear | getInstrumentsInfo priceFilter.tickSize, lotSizeFilter.basePrecision |
| OKX | BTC-USDT | BTC-USDT-SWAP | getInstruments tickSz, lotSz |
| Bitget | BTCUSDT | BTCUSDT USDT-FUTURES | getSpotSymbolInfo pricePrecision, quantityPrecision (digits) |

1. Check collateral explicitly. Kraken's example is USD. Coinbase derivatives depend on product family. Hyperliquid uses USDC collateral here. For Hyperliquid spot, join token indices against the spot universe and resolve the canonical pair name (often @index). Never substitute wrapped assets or change quote currency without approval.
2. Load the selected market's metadata. For derivatives, recompute size from contract value and unit, then check minimum contracts. Never reuse spot steps. Hyperliquid perp prices allow up to five significant figures except integer prices, with at most 6 minus szDecimals decimal places.
3. Use decimal arithmetic. For a tick of 0.05, 100.03 fails despite having two decimals. A lot of 0.001 rejects 0.0015. Reject off-grid orders unless the existing execution policy specifies rounding. Recheck minimum size, minimum notional and the risk cap after rounding.
4. Serialize plain decimal strings. Test one step below, on and above each boundary. Run `npx sdk-migration-skills verify-order --exchange all --symbol BTC/USDT --side buy --price 50000 --qty 0.001` to check offline examples. Refresh cached metadata on instrument changes.
