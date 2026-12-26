import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
function cli(...args) {
  return spawnSync(process.execPath, ["dist/cli.js", ...args], {
    env: {},
    encoding: "utf8",
    timeout: 15000,
  });
}
const order = [
  "verify-order",
  "--exchange",
  "binance",
  "--symbol",
  "BTC/USDT",
  "--side",
  "buy",
  "--price",
  "50000",
  "--qty",
  "0.001",
];
test("CLI validates flags, emits JSON and defaults to dry runs", () => {
  assert.match(cli("--help").stdout, /verify-public/);
  const check = cli(...order, "--format", "json");
  assert.equal(check.status, 0, check.stderr);
  assert.equal(JSON.parse(check.stdout)[0].mode, "dry-run");
  for (const extra of [
    ["--live=false"],
    ["--live", "--live"],
    ["--price", "0"],
    ["--unknown"],
  ])
    assert.equal(cli(...order, ...extra).status, 1);
  const live = cli(...order, "--live");
  assert.equal(live.status, 1);
  assert.match(live.stderr, /SIEBLY.*0\.1%/);
  assert.match(live.stderr, /Missing BINANCE_API_KEY/);
});
test("SDK debug mode fails closed", () => {
  const r = spawnSync(process.execPath, ["dist/cli.js", ...order], {
    env: { CBTRACE: "1" },
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /tracing/);
  assert.equal(r.stdout, "");
});
