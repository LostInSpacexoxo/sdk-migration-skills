import test from "node:test";
import assert from "node:assert/strict";
import { Socket } from "node:net";
import { exchanges, verifyOrder, mapSymbol } from "../dist/index.js";
import { ticker, increments } from "../dist/adapters.js";
import { mockOrder } from "../dist/mock.js";

const options = {
  exchange: "all",
  symbol: "BTC/USDT",
  side: "buy",
  price: "50000",
  qty: "0.001",
};
const markers = [
  "X-Gate-Channel-Id",
  "KC-API-PARTNER",
  "cbnode",
  "SIEBLY + builder",
  "broker",
  "channel_code",
  "newClientOrderId",
  "x-referer",
  "tag",
  "X-CHANNEL-API-CODE",
];
test("real SDKs sign limit orders with correct attribution without sockets", async (t) => {
  const connect = t.mock.method(Socket.prototype, "connect", () => {
    throw new Error("network forbidden");
  });
  for (const args of [
    options,
    { ...options, side: "sell", symbol: "ETH/USDT", price: "2100.00" },
  ]) {
    const results = await verifyOrder(args);
    assert.deepEqual(
      results.map((r) => r.attribution),
      markers,
    );
    assert.ok(
      results.every((r) => r.mode === "dry-run" && r.side === args.side),
    );
  }
  assert.equal(connect.mock.callCount(), 0);
});
test("mock refuses unsigned, incomplete requests", async () => {
  for (const exchange of exchanges) {
    const mock = mockOrder({ ...options, exchange });
    await assert.rejects(
      mock.transport("https://example.invalid", {
        method: "POST",
        headers: {},
        body: "{}",
      }),
    );
    assert.throws(mock.verify);
  }
});
test("reject unsafe intent, price, lot, notional, settlement and missing auth", async () => {
  for (const bad of [
    { side: "long" },
    { live: "false" },
    { price: "-1" },
    { price: "1e2" },
    { qty: "0" },
    { qty: "NaN" },
    { qty: "0.000000001" },
    { price: "1.2345" },
    { symbol: "BTC/EUR" },
    { live: true },
    { live: true, exchange: "hyperliquid" },
    { maxNotionalUsd: "251" },
  ])
    await assert.rejects(verifyOrder({ ...options, ...bad }));
  for (const bad of [
    { maxNotionalUsd: "49.999999999999999999" },
    { price: "250000.000000000000000001" },
  ])
    await assert.rejects(
      verifyOrder({ ...options, exchange: "binance", live: true, ...bad }),
      /notional/,
    );
  for (const exchange of exchanges) {
    const name =
      exchange.toUpperCase() +
      (exchange === "hyperliquid" ? "_PRIVATE_KEY" : "_API_KEY");
    const original = process.env[name];
    try {
      delete process.env[name];
      await assert.rejects(
        verifyOrder({
          ...options,
          exchange,
          live: true,
          symbol: exchange === "hyperliquid" ? "BTC/USDC:USDC" : options.symbol,
        }),
        /Missing/,
      );
    } finally {
      if (original !== undefined) process.env[name] = original;
    }
  }
});
test("public SDK methods parse native ticker and metadata envelopes without auth", async () => {
  const price = "50000",
    tick = "0.1",
    lot = "0.00001";
  const fixtures = {
    gateio: [[{ last: price }], { precision: 1, amount_precision: 5 }],
    kucoin: [
      { code: "200000", data: { price } },
      { code: "200000", data: { priceIncrement: tick, baseIncrement: lot } },
    ],
    coinbase: [{ price }, { price_increment: tick, base_increment: lot }],
    hyperliquid: [
      { BTC: price },
      { universe: [{ name: "BTC", szDecimals: 5 }] },
    ],
    kraken: [
      { error: [], result: { XBTUSDT: { c: [price] } } },
      { error: [], result: { XBTUSDT: { tick_size: tick, lot_decimals: 5 } } },
    ],
    htx: [
      { status: "ok", tick: { close: 50000 } },
      { status: "ok", data: [{ symbol: "btcusdt", pp: 1, ap: 5 }] },
    ],
    binance: [
      { price },
      {
        symbols: [
          {
            filters: [
              { filterType: "PRICE_FILTER", tickSize: tick },
              { filterType: "LOT_SIZE", stepSize: lot },
            ],
          },
        ],
      },
    ],
    bybit: [
      { retCode: 0, result: { list: [{ lastPrice: price }] } },
      {
        retCode: 0,
        result: {
          list: [
            {
              priceFilter: { tickSize: tick },
              lotSizeFilter: { basePrecision: lot },
            },
          ],
        },
      },
    ],
    okx: [
      { code: "0", msg: "", data: [{ last: price }] },
      { code: "0", msg: "", data: [{ tickSz: tick, lotSz: lot }] },
    ],
    bitget: [
      { code: "00000", data: [{ lastPr: price }] },
      {
        code: "00000",
        data: [{ pricePrecision: "1", quantityPrecision: "5" }],
      },
    ],
  };
  for (const { exchange, native } of mapSymbol(options.symbol)) {
    const symbol = exchange === "hyperliquid" ? "BTC" : native;
    const transport = async (url, { headers }) => {
      assert.doesNotMatch(
        Object.keys(headers).join(" ") + url,
        /authorization|access-key|api-key|signature=/i,
      );
      return Response.json(fixtures[exchange].shift());
    };
    assert.equal(
      String(await ticker(exchange, symbol, transport)),
      price,
      exchange,
    );
    assert.deepEqual(
      await increments(exchange, symbol, transport),
      { tick, lot },
      exchange,
    );
  }
});
