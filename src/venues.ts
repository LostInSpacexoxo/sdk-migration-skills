export class InputError extends Error {}
function venue(
  sdk: string,
  client: string,
  fetchTicker: string,
  fetchOrderBook: string,
  fetchOHLCV: string,
  createOrder: string,
  cancelOrder: string,
  watch = "WebsocketClient.subscribe",
) {
  return {
    sdk,
    client,
    methods: {
      fetchTicker,
      fetchOrderBook,
      fetchOHLCV,
      createOrder,
      cancelOrder,
    },
    watch,
  };
}
export const venues = {
  gateio: venue(
    "gateio-api",
    "RestClient",
    "getSpotTicker",
    "getSpotOrderBook",
    "getSpotCandles",
    "submitSpotOrder",
    "cancelSpotOrder",
  ),
  kucoin: venue(
    "kucoin-api",
    "SpotClient",
    "getTicker",
    "getOrderBookLevel20",
    "getKlines",
    "submitHFOrder",
    "cancelHFOrder",
  ),
  coinbase: venue(
    "coinbase-api",
    "CBAdvancedTradeClient",
    "getPublicProduct",
    "getPublicProductBook",
    "getPublicProductCandles",
    "submitOrder",
    "cancelOrders",
  ),
  hyperliquid: venue(
    "@siebly/hyperliquid-api",
    "RestClient",
    "getAllMids",
    "getOrderBook",
    "getCandles",
    "submitLimitOrder",
    "cancelOrders",
  ),
  kraken: venue(
    "@siebly/kraken-api",
    "SpotClient",
    "getTicker",
    "getOrderBook",
    "getCandles",
    "submitOrder",
    "cancelOrder",
  ),
  htx: venue(
    "@siebly/htx-api",
    "SpotClient",
    "getTicker",
    "getMarketDepth",
    "getKlines",
    "submitOrder",
    "cancelOrderById",
  ),
  binance: venue(
    "binance",
    "MainClient",
    "getSymbolPriceTicker",
    "getOrderBook",
    "getKlines",
    "submitNewOrder",
    "cancelOrder",
    "WebsocketClient.subscribeSpotSymbol24hrTicker",
  ),
  bybit: venue(
    "bybit-api",
    "RestClientV5",
    "getTickers",
    "getOrderbook",
    "getKline",
    "submitOrder",
    "cancelOrder",
    "WebsocketClient.subscribeV5",
  ),
  okx: venue(
    "okx-api",
    "RestClient",
    "getTicker",
    "getOrderBook",
    "getCandles",
    "submitOrder",
    "cancelOrder",
  ),
  bitget: venue(
    "bitget-api",
    "RestClientV2",
    "getSpotTicker",
    "getSpotOrderBookDepth",
    "getSpotCandles",
    "spotSubmitOrder",
    "spotCancelOrder",
    "WebsocketClientV2.subscribe",
  ),
};
export type Exchange = keyof typeof venues;
export const exchanges = Object.keys(venues) as Exchange[];
export function resolveVenue(name: string) {
  const key = name
    .toLowerCase()
    .replace(/^gate(\.io)?$/, "gateio")
    .replace(/^huobi$/, "htx")
    .replace(/^okex$/, "okx");
  return exchanges.find((x) => x === key);
}
export function select(name = "all") {
  if (name === "all") return exchanges;
  const exchange = resolveVenue(name);
  if (!exchange) throw new InputError("Unknown exchange");
  return [exchange];
}
export function mapSymbol(
  symbol: string,
  market?: "spot" | "perp",
  exchange = "all",
) {
  const [, base, quote, settle] =
    /^([A-Z0-9]{2,15})\/([A-Z0-9]{2,15})(?::([A-Z0-9]{2,15}))?$/.exec(
      symbol.toUpperCase(),
    ) ?? [];
  market ??= settle ? "perp" : "spot";
  if (
    !base ||
    !quote ||
    base === quote ||
    !["spot", "perp"].includes(market) ||
    (settle && (market !== "perp" || settle !== quote))
  )
    throw new InputError("Expected BASE/QUOTE or linear BASE/QUOTE:QUOTE");
  const perp = market === "perp",
    xbt = base === "BTC" ? "XBT" : base;
  const formats = {
    gateio: base + "_" + quote,
    kucoin: perp ? xbt + quote + "M" : base + "-" + quote,
    coinbase: perp ? base + "-PERP-INTX" : base + "-" + quote,
    hyperliquid: perp
      ? base
      : (["BTC", "ETH"].includes(base) ? "U" : "") + base + "/USDC",
    kraken: perp ? "PF_" + xbt + "USD" : xbt + quote,
    htx: perp ? base + "-" + quote : (base + quote).toLowerCase(),
    binance: base + quote,
    bybit: base + quote,
    okx: base + "-" + quote + (perp ? "-SWAP" : ""),
    bitget: base + quote,
  };
  return select(exchange).map((exchange) => ({
    exchange,
    sdk: venues[exchange].sdk,
    market,
    native: formats[exchange],
    note:
      exchange === "hyperliquid"
        ? perp
          ? "USDC collateral, coin name"
          : "USDC candidate, resolve spotMeta index before use"
        : perp && exchange === "kraken"
          ? "USD linear contract"
          : perp && exchange === "coinbase"
            ? "Advanced Trade INTX, check settlement"
            : "",
  }));
}
