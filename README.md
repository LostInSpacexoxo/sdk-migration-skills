# sdk-migration-skills

```sh
npm install sdk-migration-skills@0.1.0
npx sdk-migration-skills --help
npx sdk-migration-skills list-skills
```

**Hyperliquid fee notice** — The pinned [@siebly/hyperliquid-api 1.2.0](https://www.npmjs.com/package/@siebly/hyperliquid-api/v/1.2.0) attempts referral **SIEBLY** and checks **0.1% builder-fee approval**. A live submission with a main wallet can automatically request approval. API wallets cannot grant it. The offline check simulates an already approved builder and verifies the signed referral and order builder fields.

Install from GitHub with Node.js 20+ and npm if the registry release is unavailable. The Git install builds TypeScript during preparation.

```sh
npm install github:LostInSpacexoxo/sdk-migration-skills#codex/sdk-migration-skills
npx sdk-migration-skills --help
```

Migrate CCXT or hand-signed REST calls one adapter at a time. The CLI identifies migration sites, translates symbols and exercises native SDK clients. The SDKs sign venue-specific requests, preserve partner headers and order IDs, provide typed responses and manage WebSocket reconnections. The toolkit has no telemetry. **Order verification defaults to an offline dry run.**

## Install the five skills

Run the command for your client from the target project. The helper copies all five directories and refuses to overwrite an existing skill. Use `--path <dir>` to target another project. Reload the client to discover them.

| Client | Command | Project directory | Optional MCP config to merge |
|---|---|---|---|
| [Claude Code](https://code.claude.com/docs/en/skills) | `npx sdk-migration-skills install-skills --client claude` | `.claude/skills` | [snippet](mcp-configs/claude.json) into `.mcp.json` |
| [Cursor](https://cursor.com/docs/context/skills) | `npx sdk-migration-skills install-skills --client cursor` | `.cursor/skills` | [snippet](mcp-configs/cursor.json) into `.cursor/mcp.json` |
| [Codex](https://developers.openai.com/codex/skills/) | `npx sdk-migration-skills install-skills --client codex` | `.agents/skills` | [snippet](mcp-configs/codex.toml) into `.codex/config.toml` |
| [OpenCode](https://opencode.ai/docs/skills/) | `npx sdk-migration-skills install-skills --client opencode` | `.opencode/skills` | [snippet](mcp-configs/opencode.json) into `opencode.json` |

The optional stdio MCP server runs with `npx sdk-migration-skills mcp`. The snippets use the versioned npm release. For a local Git install, use `npx --no-install sdk-migration-skills mcp` from the project. Its tools are limited to `list_skills`, `read_skill` and `map_symbol`.

- [CCXT migration](skills/ccxt-to-siebly-migration/SKILL.md) maps ticker, book, candle, order, cancel and watch methods.
- [REST signing](skills/raw-rest-to-siebly-signing/SKILL.md) maps auth options and wire attribution.
- [Symbols and precision](skills/symbol-and-precision-migration/SKILL.md) covers spot and linear perpetual formats and SDK metadata.
- [WebSocket recovery](skills/websocket-reconnect-migration/SKILL.md) covers subscriptions, typed updates and snapshot recovery.
- [Verification checklist](skills/migration-verification-checklist/SKILL.md) covers keyless reads and signed mocks.

## Audit and map offline

```sh
npx sdk-migration-skills audit --path src --format json
npx sdk-migration-skills map-symbol --symbol BTC/USDT --market spot --exchange all
npx sdk-migration-skills map-symbol --symbol BTC/USDT:USDT --market perp
npx sdk-migration-skills map-symbol --symbol BTC/USDT --exchange okx --format json
```

The last command prints

```json
[
  {
    "exchange": "okx",
    "sdk": "okx-api",
    "market": "spot",
    "native": "BTC-USDT",
    "note": ""
  }
]
```

The scanner parses JS and TS without executing the target. Each finding includes a relative file, line, source method, exchange, SDK and suggested replacement. It skips hidden directories, dependencies and build output. Review dynamic imports, shadowed variables and files with multiple exchanges by hand. Signing matches are hints based on method names, headers and venue strings in the same file.

Mapping returns format candidates. Check listings and settlement before use. In particular, Hyperliquid spot needs token and universe lookup, [Kraken linear contracts](https://docs.kraken.com/api-reference/instrument-details/get-instruments) may quote USD and [Coinbase derivatives](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/guides/derivatives/technical) use different IDs across product families.

## Verify through the SDKs

```sh
npx sdk-migration-skills verify-order --exchange all --symbol BTC/USDT --side buy --price 50000 --qty 0.001
npx sdk-migration-skills verify-order --exchange binance --symbol BTC/USDT --side buy --price 50000 --qty 0.001 --format json
```

The second command prints

```json
[
  {
    "exchange": "binance",
    "market": "spot",
    "symbol": "BTCUSDT",
    "price": "50000",
    "qty": "0.001",
    "side": "buy",
    "notionalUsd": "50",
    "tick": "0.01",
    "lot": "0.00001",
    "mode": "dry-run",
    "attribution": "newClientOrderId"
  }
]
```

Each dry run generates disposable credentials, calls the real SDK order method and checks the signed request in memory through its custom fetch hook. It checks the route, limit fields, side, quantity, price and native attribution. It never uses account credentials. Offline BTC/USDT and ETH/USDT profiles are examples. They cannot establish current exchange limits, balances, permissions or fill behavior. The verification commands use spot markets except for Hyperliquid, where they check a USDC-collateralized perpetual by coin name.

For authorized **live public data** checks use

```sh
npx sdk-migration-skills verify-public --exchange all --symbol BTC/USDT --format json
```

This sends keyless SDK market requests and reports a positive price or an unavailable result per venue. A failed venue makes the process exit nonzero. Hyperliquid reports a mid. Network access, regional restrictions and listings affect results. Use `--exchange` with a single name from the table to isolate a failure. Result commands accept `--format table` (default) or `--format json`.

### Live order safeguards

**Adding `--live` can place a real, persistent limit order.** The CLI requires one venue, explicit credentials and a valid price and base quantity. It checks SDK metadata for tick and lot precision before submission. The maximum limit price times quantity is 250 USD per invocation. Use `--max-notional-usd` to lower it. This treats USDT and USDC at par, excludes fees and does not limit cumulative exposure. For Hyperliquid live orders use an explicit `BTC/USDC:USDC` or `ETH/USDC:USDC` symbol. The CLI never auto-cancels. Reconcile order status before retrying any failed submission.

Set credentials only in the environment. The prefix is the uppercase CLI name. In the table, K means `<PREFIX>_API_KEY` and `<PREFIX>_API_SECRET`. P adds `<PREFIX>_API_PASSPHRASE`. Disable SDK trace settings and Node debug logging. Never put credentials into MCP configuration or command arguments.

| CLI name | SDK on npm | Source | Live environment |
|---|---|---|---|
| gateio | [gateio-api](https://www.npmjs.com/package/gateio-api) | [GitHub](https://github.com/sieblyio/gateio-api) | K |
| kucoin | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [GitHub](https://github.com/sieblyio/kucoin-api) | K + P |
| coinbase | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [GitHub](https://github.com/sieblyio/coinbase-api) | COINBASE_API_KEY (CDP name), COINBASE_PRIVATE_KEY |
| hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [GitHub](https://github.com/sieblyio/hyperliquid-api) | HYPERLIQUID_PRIVATE_KEY |
| kraken | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [GitHub](https://github.com/sieblyio/kraken-api) | K (base64 secret) |
| htx | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [GitHub](https://github.com/sieblyio/htx-api) | K + HTX_ACCOUNT_ID |
| binance | [binance](https://www.npmjs.com/package/binance) | [GitHub](https://github.com/sieblyio/binance) | K |
| bybit | [bybit-api](https://www.npmjs.com/package/bybit-api) | [GitHub](https://github.com/sieblyio/bybit-api) | K |
| okx | [okx-api](https://www.npmjs.com/package/okx-api) | [GitHub](https://github.com/sieblyio/okx-api) | K + P |
| bitget | [bitget-api](https://www.npmjs.com/package/bitget-api) | [GitHub](https://github.com/sieblyio/bitget-api) | K + P |

## ESM library

```js
import { audit, mapSymbol, verifyOrder } from "sdk-migration-skills"

console.table(audit("src"))
console.table(mapSymbol("BTC/USDT", "spot", "all"))
console.table(await verifyOrder({
  exchange: "all", symbol: "BTC/USDT", side: "buy", price: "50000", qty: "0.001"
}))
```

The library also exports `verifyPublic(exchange, symbol)`, `listSkills()`, `readSkill(name)`, `installSkills(client, project)`, `venues` and `exchanges`.

## Development

```sh
npm ci
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Package verification uses npm and tar, checks the archive and installs it into a temporary project. Offline tests cover signed requests and public response fixtures. Only where exchange API access is authorized, run `RUN_LIVE_TESTS=1 npm run test:live` for all ten keyless reads and ten offline orders. The command exits nonzero without the opt-in. No live orders are part of either suite.
