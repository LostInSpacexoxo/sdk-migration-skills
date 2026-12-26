# SDK migration skills v0.1.0

## Goal
Help JS and TS projects migrate CCXT and custom exchange requests to the ten Siebly SDKs. Ship five agent playbooks and an installable Node 20+ ESM CLI and library.

## Decisions
Share venue mappings between the scanner, symbol converter and verification commands. Use public SDK reads for online checks. Exercise real SDK signing against isolated mocks with disposable credentials for offline checks. Preserve SDK attribution and fail closed on invalid orders. Require explicit live intent, one venue, credentials and a bounded USD notional. Keep skill installation project-local and MCP tools offline.

Use BTC and ETH against USDT as offline order profiles. Hyperliquid verification checks USDC perpetuals and requires explicit settlement on live orders. Read current increments through SDKs before live submission. Treat stablecoins at par for the USD 250 per-order ceiling.

## Acceptance
All ten venues have spot and perpetual symbol guidance, native call and auth mappings, keyless public probes and signed order checks. Five discoverable skills work with four agent clients. Help, scanning, mapping and default order verification work offline. Diagnostics never expose credentials.

## Test plan
Cover fixtures, symbol formats, skill structure, order precision, live guards and signed wire requests offline. Run typecheck, lint, build and a packed install smoke test. Check the live suite fails without opt-in. Reserve enabled public checks for environments authorized to access exchange APIs.
