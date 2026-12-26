import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { audit, mapSymbol } from "../dist/index.js";

test("spot and linear contract formats in venue order", () => {
  const symbols = (symbol, market) =>
    mapSymbol(symbol, market).map((r) => r.native);
  assert.deepEqual(symbols("BTC/USDT"), [
    "BTC_USDT",
    "BTC-USDT",
    "BTC-USDT",
    "UBTC/USDC",
    "XBTUSDT",
    "btcusdt",
    "BTCUSDT",
    "BTCUSDT",
    "BTC-USDT",
    "BTCUSDT",
  ]);
  assert.deepEqual(symbols("BTC/USDT:USDT"), [
    "BTC_USDT",
    "XBTUSDTM",
    "BTC-PERP-INTX",
    "BTC",
    "PF_XBTUSD",
    "BTC-USDT",
    "BTCUSDT",
    "BTCUSDT",
    "BTC-USDT-SWAP",
    "BTCUSDT",
  ]);
  assert.deepEqual(symbols("BTC/USDT", "perp"), symbols("BTC/USDT:USDT"));
  assert.equal(mapSymbol("eth/usdt", "spot", "gate.io")[0].native, "ETH_USDT");
  for (const symbol of [
    "BTC",
    "BTC/USDT:BTC",
    "BTC/USDT:USDT-123",
    "BTC/USD:USD",
  ])
    assert.throws(() => mapSymbol(symbol, "spot"));
  assert.throws(() => mapSymbol("BTC/USD", "perp", "unknown"));
});
test("scanner resolves mixed import styles, calls and signing without copying source", () => {
  const dir = mkdtempSync(join(tmpdir(), "audit-"));
  try {
    writeFileSync(
      join(dir, "a.ts"),
      `import lib from 'ccxt'
 const ex = new lib.binance()
 await ex.fetchTicker('BTC/USDT')
 const other = new lib.pro.bybit()
 other.watchOrderBook('BTC/USDT')
 // other.createOrder()
 `,
    );
    writeFileSync(
      join(dir, "b.cjs"),
      `const {okx: Venue} = require('ccxt')
 new Venue().cancelOrder()
 const endpoint = 'https://api.kucoin.com'
 crypto.createHmac('sha256', process.env.DO_NOT_PRINT)
 `,
    );
    const rows = audit(dir);
    assert.ok(rows.some((r) => r.kind === "import"));
    assert.ok(
      rows.some(
        (r) =>
          r.sdk === "binance" && r.target === "MainClient.getSymbolPriceTicker",
      ),
    );
    assert.ok(
      rows.some(
        (r) =>
          r.sdk === "bybit-api" && r.target === "WebsocketClient.subscribeV5",
      ),
    );
    assert.ok(
      rows.some(
        (r) => r.sdk === "okx-api" && r.target === "RestClient.cancelOrder",
      ),
    );
    assert.ok(rows.some((r) => r.kind === "signing" && r.sdk === "kucoin-api"));
    assert.doesNotMatch(JSON.stringify(rows), /DO_NOT_PRINT|createOrder/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("signing headers and aliased crypto imports identify raw REST migrations", () => {
  const dir = mkdtempSync(join(tmpdir(), "raw-"));
  try {
    writeFileSync(
      join(dir, "ok.ts"),
      "const headers = {'OK-ACCESS-SIGN': compute(request)}",
    );
    writeFileSync(
      join(dir, "kr.ts"),
      "import {createHmac as mac} from 'node:crypto'; const url = `https://api.kraken.com/\${endpoint}`; mac('sha512', secret)",
    );
    const rows = audit(dir);
    assert.deepEqual(rows.map((row) => row.sdk).sort(), [
      "@siebly/kraken-api",
      "okx-api",
    ]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
