import { RestClient as Gate, type CustomFetch } from "gateio-api";
import { SpotClient as Kucoin } from "kucoin-api";
import { CBAdvancedTradeClient as Coinbase } from "coinbase-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { SpotClient as Htx } from "@siebly/htx-api";
import { MainClient as Binance } from "binance";
import { RestClientV5 as Bybit } from "bybit-api";
import { RestClient as Okx } from "okx-api";
import { RestClientV2 as Bitget } from "bitget-api";
import type { Exchange } from "./venues.js";

export async function ticker(
  exchange: Exchange,
  symbol: string,
  customFetchFn?: CustomFetch,
) {
  const options = { customFetchFn };
  switch (exchange) {
    case "gateio":
      return (
        await new Gate(options).getSpotTicker({ currency_pair: symbol })
      )[0]?.last;
    case "kucoin":
      return (await new Kucoin(options).getTicker({ symbol })).data.price;
    case "coinbase":
      return (
        await new Coinbase(options).getPublicProduct({ product_id: symbol })
      ).price;
    case "hyperliquid":
      return (await new Hyperliquid(options).getAllMids())[symbol];
    case "kraken":
      return Object.values(
        (await new Kraken(options).getTicker({ pair: symbol })).result,
      )[0]?.c[0];
    case "htx":
      return (await new Htx(options).getTicker({ symbol })).tick.close;
    case "binance": {
      const data = await new Binance(options).getSymbolPriceTicker({ symbol });
      return Array.isArray(data)
        ? data.find((row) => row.symbol === symbol)?.price
        : data.price;
    }
    case "bybit": {
      const data = await new Bybit(options).getTickers({
        category: "spot",
        symbol,
      });
      return data.retCode === 0 ? data.result.list[0]?.lastPrice : undefined;
    }
    case "okx":
      return (await new Okx(options).getTicker({ instId: symbol }))[0]?.last;
    case "bitget":
      return (await new Bitget(options).getSpotTicker({ symbol })).data[0]
        ?.lastPr;
  }
}
export type Order = {
  exchange: Exchange;
  symbol: string;
  side: "buy" | "sell";
  price: string;
  qty: string;
};
export type Auth = {
  key: string;
  secret: string;
  passphrase: string;
  account: string;
};

export async function submit(
  { exchange, symbol, side, price, qty }: Order,
  { key, secret, passphrase, account }: Auth,
  customFetchFn?: CustomFetch,
) {
  const options = { apiKey: key, apiSecret: secret, customFetchFn };
  const upper = side === "buy" ? "BUY" : "SELL";
  switch (exchange) {
    case "gateio":
      return (
        await new Gate(options).submitSpotOrder({
          currency_pair: symbol,
          account: "spot",
          side,
          type: "limit",
          amount: qty,
          price,
          time_in_force: "gtc",
        })
      ).id;
    case "kucoin":
      return (
        await new Kucoin({
          ...options,
          apiPassphrase: passphrase,
        }).submitHFOrder({ symbol, side, type: "limit", size: qty, price })
      ).data.orderId;
    case "coinbase": {
      const res = await new Coinbase({
        cdpApiKey: { name: key, privateKey: secret },
        customFetchFn,
      }).submitOrder({
        product_id: symbol,
        side: upper,
        order_configuration: {
          limit_limit_gtc: {
            base_size: qty,
            limit_price: price,
            post_only: false,
          },
        },
      });
      return res.success && res.success_response?.order_id;
    }
    case "hyperliquid": {
      const res = await new Hyperliquid({
        privateKey: secret,
        customFetchFn,
      }).submitLimitOrder({ symbol, side, price, size: qty });
      const status = res.status === "ok" && res.response.data.statuses[0];
      return (
        status &&
        ("resting" in status
          ? status.resting.oid
          : "filled" in status
            ? status.filled.oid
            : false)
      );
    }
    case "kraken":
      return (
        await new Kraken(options).submitOrder({
          pair: symbol,
          type: side,
          ordertype: "limit",
          volume: qty,
          price,
        })
      ).result.txid[0];
    case "htx":
      return (
        await new Htx(options).submitOrder({
          "account-id": account,
          symbol,
          type: `${side}-limit`,
          amount: qty,
          price,
        })
      ).data;
    case "binance":
      return (
        await new Binance({
          api_key: key,
          api_secret: secret,
          customFetchFn,
        }).submitNewOrder({
          symbol,
          side: upper,
          type: "LIMIT",
          timeInForce: "GTC",
          quantity: qty,
          price,
        })
      ).orderId;
    case "bybit": {
      const res = await new Bybit({ key, secret, customFetchFn }).submitOrder({
        category: "spot",
        symbol,
        side: side === "buy" ? "Buy" : "Sell",
        orderType: "Limit",
        qty,
        price,
      });
      return res.retCode === 0 && res.result.orderId;
    }
    case "okx": {
      const [res] = await new Okx({
        ...options,
        apiPass: passphrase,
      }).submitOrder({
        instId: symbol,
        tdMode: "cash",
        side,
        ordType: "limit",
        sz: qty,
        px: price,
      });
      return res?.sCode === "0" && res.ordId;
    }
    case "bitget":
      return (
        await new Bitget({ ...options, apiPass: passphrase }).spotSubmitOrder({
          symbol,
          side,
          orderType: "limit",
          force: "gtc",
          size: qty,
          price,
        })
      ).data.orderId;
  }
}

export function step(places?: number | string) {
  const n = Number(places);
  if (
    places == null ||
    places === "" ||
    !Number.isInteger(n) ||
    n < 0 ||
    n > 18
  )
    throw new Error("Missing precision");
  return n === 0 ? "1" : "0." + "0".repeat(n - 1) + "1";
}

export async function increments(
  exchange: Exchange,
  symbol: string,
  customFetchFn?: CustomFetch,
) {
  const options = { customFetchFn };
  switch (exchange) {
    case "gateio": {
      const pair = await new Gate(options).getSpotCurrencyPair({
        currency_pair: symbol,
      });
      return { tick: step(pair.precision), lot: step(pair.amount_precision) };
    }
    case "kucoin": {
      const { data } = await new Kucoin(options).getSymbol({ symbol });
      return { tick: data.priceIncrement, lot: data.baseIncrement };
    }
    case "coinbase": {
      const product = await new Coinbase(options).getPublicProduct({
        product_id: symbol,
      });
      return {
        tick: product.price_increment || product.quote_increment,
        lot: product.base_increment,
      };
    }
    case "hyperliquid": {
      const asset = (
        await new Hyperliquid(options).getPerpMetadata()
      ).universe.find((a) => a.name === symbol);
      if (!asset) throw new Error("Missing asset");
      return { tick: step(6 - asset.szDecimals), lot: step(asset.szDecimals) };
    }
    case "kraken": {
      const pair = Object.values(
        (await new Kraken(options).getAssetPairs({ pair: symbol })).result,
      )[0];
      return {
        tick: pair?.tick_size ?? step(pair?.pair_decimals),
        lot: step(pair?.lot_decimals),
      };
    }
    case "htx": {
      const pair = (
        await new Htx(options).getMarketSymbolsSettings({ symbols: symbol })
      ).data.find((row) => row.symbol === symbol);
      return { tick: step(pair?.pp), lot: step(pair?.ap) };
    }
    case "binance": {
      const filters = (await new Binance(options).getExchangeInfo({ symbol }))
        .symbols[0]?.filters;
      return {
        tick: filters?.find((f) => f.filterType === "PRICE_FILTER")?.tickSize,
        lot: filters?.find((f) => f.filterType === "LOT_SIZE")?.stepSize,
      };
    }
    case "bybit": {
      const pair = (
        await new Bybit(options).getInstrumentsInfo({
          category: "spot",
          symbol,
        })
      ).result.list[0];
      return {
        tick: pair?.priceFilter.tickSize,
        lot: pair?.lotSizeFilter.basePrecision,
      };
    }
    case "okx": {
      const [pair] = await new Okx(options).getInstruments({
        instType: "SPOT",
        instId: symbol,
      });
      return { tick: pair?.tickSz, lot: pair?.lotSz };
    }
    case "bitget": {
      const pair = (await new Bitget(options).getSpotSymbolInfo({ symbol }))
        .data[0];
      return {
        tick: step(pair?.pricePrecision),
        lot: step(pair?.quantityPrecision),
      };
    }
  }
}
