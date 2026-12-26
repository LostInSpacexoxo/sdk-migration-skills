import { execFileSync } from "node:child_process";
if (process.env.RUN_LIVE_TESTS !== "1") {
  console.error("Public exchange reads require RUN_LIVE_TESTS=1");
  process.exit(1);
}
execFileSync("npm", ["run", "build"], { stdio: "inherit" });
const { verifyPublic, verifyOrder } = await import("../dist/index.js");
const symbol = "BTC/USDT";
const results = await verifyPublic("all", symbol);
console.table(results);
const orders = await verifyOrder({
  exchange: "all",
  symbol,
  side: "buy",
  price: "50000",
  qty: "0.001",
});
console.table(orders);
if (
  results.length !== 10 ||
  results.some((r) => !r.ok) ||
  orders.length !== 10 ||
  orders.some((r) => r.mode !== "dry-run" || !r.attribution)
)
  process.exitCode = 1;
