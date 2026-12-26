#!/usr/bin/env node
import { parseArgs } from "node:util";
import { InputError, mapSymbol, exchanges } from "./venues.js";
import { listSkills, installSkills } from "./skills.js";
import { verifyPublic, verifyOrder, notice } from "./verify.js";

const help = `sdk-migration-skills 0.1.0

audit --path <dir>
map-symbol --symbol BTC/USDT [--market spot|perp] [--exchange all|<name>]
verify-public --exchange all|<name> --symbol BTC/USDT
verify-order --exchange all|<name> --symbol BTC/USDT --side buy|sell --price <p> --qty <q> [--live] [--max-notional-usd 250]
list-skills
install-skills --client claude|cursor|codex|opencode [--path <dir>]
mcp

Use --format table|json for results. Exchanges: ${exchanges.join(", ")}.
Orders are offline dry runs by default. --live can place a real order on one exchange.
${notice}`;
const commands: Record<string, string[]> = {
  audit: ["path"],
  "map-symbol": ["symbol", "market", "exchange"],
  "verify-public": ["exchange", "symbol"],
  "verify-order": [
    "exchange",
    "symbol",
    "side",
    "price",
    "qty",
    "live",
    "max-notional-usd",
  ],
  "list-skills": [],
  "install-skills": ["client", "path"],
  mcp: [],
};
async function run() {
  const [command, ...args] = process.argv.slice(2);
  if (
    !command ||
    process.argv.slice(2).some((a) => a === "--help" || a === "-h")
  )
    return console.log(help);
  if (!Object.hasOwn(commands, command))
    throw new InputError("Unknown command. See --help");
  if (command === "mcp") {
    if (args.length) throw new InputError("mcp takes no options");
    return (await import("./mcp.js")).serve();
  }
  const flags = [...commands[command]!, "format"];
  const { values: v, tokens } = parseArgs({
    args,
    tokens: true,
    options: Object.fromEntries(
      flags.map((name) => [
        name,
        { type: name === "live" ? ("boolean" as const) : ("string" as const) },
      ]),
    ),
  });
  if (tokens.length !== Object.keys(v).length)
    throw new InputError("Repeated or invalid option");
  const format = v.format ?? "table";
  if (format !== "json" && format !== "table")
    throw new InputError("Expected table or json");
  function required(name: string) {
    const value = v[name];
    if (!value || typeof value !== "string")
      throw new InputError("Missing --" + name);
    return value;
  }
  function show(rows: object[]) {
    if (format === "json") console.log(JSON.stringify(rows, null, 2));
    else console.table(rows);
  }
  switch (command) {
    case "list-skills":
      return show(listSkills());
    case "install-skills":
      return show(
        installSkills(
          required("client"),
          v.path === undefined ? "." : required("path"),
        ),
      );
    case "audit":
      return show((await import("./audit.js")).audit(required("path")));
    case "map-symbol": {
      const market = v.market;
      if (market !== undefined && market !== "spot" && market !== "perp")
        throw new InputError("Expected spot or perp");
      return show(
        mapSymbol(
          required("symbol"),
          market,
          v.exchange === undefined ? "all" : required("exchange"),
        ),
      );
    }
    case "verify-public": {
      const results = await verifyPublic(
        required("exchange"),
        required("symbol"),
      );
      show(results);
      if (results.some((r) => !r.ok)) process.exitCode = 1;
      return;
    }
    case "verify-order": {
      if (v.live) console.error("LIVE — real limit order requested. " + notice);
      const side = required("side");
      if (side !== "buy" && side !== "sell")
        throw new InputError("Expected buy or sell");
      return show(
        await verifyOrder({
          exchange: required("exchange"),
          symbol: required("symbol"),
          side,
          price: required("price"),
          qty: required("qty"),
          live: v.live === true,
          maxNotionalUsd:
            v["max-notional-usd"] === undefined
              ? undefined
              : required("max-notional-usd"),
        }),
      );
    }
  }
}
run().catch((error) => {
  console.error(
    error instanceof InputError
      ? error.message
      : "Command failed. Check options and file access with --help.",
  );
  process.exitCode = 1;
});
