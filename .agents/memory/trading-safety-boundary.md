---
name: Trading safety boundary
description: The non-obvious safety rule for connecting this app to a real crypto exchange.
---

Paper trading is the default and must remain separate from live execution. The presence of exchange credentials alone must never switch the app into live trading; live mode requires a verified server-side adapter, explicit risk limits, and a deliberate user acknowledgement.

**Why:** The user's available capital is essential household money, and the application cannot promise profit or safely infer that an exchange connection is ready for order placement.

**How to apply:** When extending CoinEx support, implement read-only connectivity and paper simulation first, keep secrets server-side, block order placement on missing/failed verification, and make the live gate visible in both the API and UI.