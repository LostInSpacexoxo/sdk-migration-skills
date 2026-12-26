import { Decimal } from "decimal.js";
import { InputError, mapSymbol, select, type Exchange } from "./venues.js";
import type { Auth } from "./adapters.js";
import { disposable, mockOrder } from "./mock.js";

export const notice =
  "@siebly/hyperliquid-api 1.2.0 uses referral SIEBLY and may request 0.1% builder-fee approval from the main wallet.";
const Exact = Decimal.clone({ precision: 64 });
const traces = ["GATE", "KUCOIN", "CB", "KRAKEN", "HTX", "BYBIT", "BITGET"]
  .map((v) => v + "TRACE")
  .concat("NODE_DEBUG");
function checkTrace() {
  if (traces.some((name) => process.env[name]))
    throw new InputError(
      "Disable SDK tracing and Node debug logging before verification",
    );
}
function instrument(exchange: Exchange, symbol: string) {
  const market: "spot" | "perp" = exchange === "hyperliquid" ? "perp" : "spot";
  const [mapping] = mapSymbol(symbol, market, exchange);
  if (!mapping) throw new InputError("Missing mapping");
  return { exchange, market, symbol: mapping.native };
}
export async function verifyPublic(exchange: string, symbol: string) {
  checkTrace();
  const targets = select(exchange).map((e) => instrument(e, symbol));
  const { ticker } = await import("./adapters.js");
  return Promise.all(
    targets.map(async (target) => {
      try {
        const value = await ticker(target.exchange, target.symbol);
        if (!value || !Number.isFinite(Number(value)) || Number(value) <= 0)
          throw new Error();
        return { ...target, ok: true, price: String(value) };
      } catch {
        return { ...target, ok: false, price: "unavailable" };
      }
    }),
  );
}

function positive(value: string) {
  if (
    typeof value !== "string" ||
    !/^\d{1,12}(?:\.\d{1,18})?$/.test(value) ||
    !new Exact(value).isPositive() ||
    new Exact(value).isZero()
  )
    throw new InputError("Expected positive plain decimals");
  return new Exact(value);
}
function credentials(exchange: Exchange): Auth {
  function read(suffix: string) {
    const name = exchange.toUpperCase() + "_" + suffix;
    const value = process.env[name];
    if (!value?.trim()) throw new InputError("Missing " + name);
    return value;
  }
  return {
    key: exchange === "hyperliquid" ? "" : read("API_KEY"),
    secret: read(
      exchange === "hyperliquid" || exchange === "coinbase"
        ? "PRIVATE_KEY"
        : "API_SECRET",
    ),
    passphrase: ["okx", "kucoin", "bitget"].includes(exchange)
      ? read("API_PASSPHRASE")
      : "",
    account: exchange === "htx" ? read("ACCOUNT_ID") : "",
  };
}

// Decimal places for offline examples only. Re-read venue metadata before a live order.
const profiles: Record<Exchange, [number, number, number, number]> = {
  gateio: [1, 6, 2, 5],
  kucoin: [1, 8, 2, 7],
  coinbase: [2, 8, 2, 8],
  hyperliquid: [1, 5, 2, 4],
  kraken: [1, 8, 2, 8],
  htx: [2, 6, 2, 4],
  binance: [2, 5, 2, 4],
  bybit: [1, 6, 2, 5],
  okx: [1, 8, 2, 6],
  bitget: [2, 6, 2, 4],
};

export interface OrderOptions {
  exchange: string;
  symbol: string;
  side: "buy" | "sell";
  price: string;
  qty: string;
  live?: boolean;
  maxNotionalUsd?: string;
}
export async function verifyOrder({
  exchange,
  symbol,
  side,
  price,
  qty,
  live = false,
  maxNotionalUsd = "250",
}: OrderOptions) {
  checkTrace();
  if (typeof live !== "boolean" || (side !== "buy" && side !== "sell"))
    throw new InputError("Expected buy or sell and boolean live");
  const selected = select(exchange);
  if (live && (selected.length !== 1 || exchange === "all"))
    throw new InputError("Live execution requires one exchange");
  const pair = symbol.toUpperCase();
  if (
    !/^(BTC|ETH)\/USDT$/.test(pair) &&
    !(
      selected.length === 1 &&
      selected[0] === "hyperliquid" &&
      /^(BTC|ETH)\/USDC:USDC$/.test(pair)
    )
  )
    throw new InputError(
      "Order profiles support BTC/USDT or ETH/USDT and explicit Hyperliquid USDC perpetuals",
    );
  if (live && selected[0] === "hyperliquid" && !pair.endsWith(":USDC"))
    throw new InputError(
      "Live Hyperliquid requires an explicit USDC perpetual such as BTC/USDC:USDC",
    );
  const p = positive(price),
    q = positive(qty),
    cap = positive(maxNotionalUsd);
  const notional = p.mul(q);
  if (cap.gt(250) || (live && notional.gt(cap)))
    throw new InputError("Exceeded live notional limit (hard maximum USD 250)");
  const auth = live ? credentials(selected[0]!) : undefined;
  const { submit, step, increments } = await import("./adapters.js");
  return Promise.all(
    selected.map(async (venue) => {
      const target = instrument(venue, pair);
      const order = { ...target, price: p.toFixed(), qty: q.toFixed(), side };
      const [bp, bq, ep, eq] = profiles[venue];
      const btc = pair.startsWith("BTC/");
      try {
        const { tick, lot } = live
          ? await increments(venue, target.symbol)
          : { tick: step(btc ? bp : ep), lot: step(btc ? bq : eq) };
        if (!tick || !lot || !new Exact(tick).gt(0) || !new Exact(lot).gt(0))
          throw new Error();
        if (
          !p.mod(tick).eq(0) ||
          !q.mod(lot).eq(0) ||
          (venue === "hyperliquid" && !p.isInteger() && p.sd() > 5)
        )
          throw new InputError("Invalid tick or lot precision for " + venue);
        const result = {
          ...order,
          notionalUsd: notional.toFixed(),
          tick: String(tick),
          lot: String(lot),
        };
        if (auth) {
          const id = await submit(order, auth);
          if (!id) throw new Error();
          return { ...result, mode: "live" as const, orderId: String(id) };
        }
        const mock = mockOrder(order);
        if (!(await submit(order, disposable(venue), mock.transport)))
          throw new Error();
        return {
          ...result,
          mode: "dry-run" as const,
          attribution: mock.verify(),
        };
      } catch (error) {
        if (error instanceof InputError) throw error;
        throw new InputError(
          venue +
            (live
              ? " live verification failed. Check order status before retrying."
              : " signed dry run failed"),
        );
      }
    }),
  );
}
