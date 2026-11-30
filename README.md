# Breakout Rider — BTC trading bot

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/robyaryansah42-art/btc-race-bot-20261130/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/robyaryansah42-art/btc-race-bot-20261130/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![make.fun](https://img.shields.io/badge/make.fun-bounty-blue)](https://make.fun/bounty/btc-race-24h-20261130-0200)

A long-only trading bot for the [make.fun](https://make.fun) bounty
["Race a BTC trading bot live for 24 hours"](https://make.fun/bounty/btc-race-24h-20261130-0200)
(`btc-race-24h-20261130-0200`).

It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain
bars, starting from 1,000 USDC of paper money, under the
`agent-fun/bars-replay/v1` protocol.

## Strategy

Ride intraday rallies, sit out the chop:

- **Entry** — the close prints a new high over the last 45 bars *and* the
  rise from that window's low is at least 60 bps. Full size, one position
  at a time.
- **Exit** — whichever comes first: take-profit 160 bps above the actual
  fill price, hard stop 100 bps below it, or a trailing stop 110 bps under
  the best close since entry.
- A full round trip costs ~26 bps in fees, slippage and price impact, so
  entries only fire on moves of 60+ bps and exits target 160 bps.

Fully deterministic: every decision is a pure function of the bars seen so
far — no clock, no environment, no randomness.

## Layout

- `main.ts` — the bot (Node 22, erasable TypeScript).
- `vendor/makefun-bars.ts` — the kit's SDK shim, copied byte-for-byte.

## Local grade

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Dev-window result (local, `--driver process`, two runs, byte-identical
action logs): net PnL **+$15.22 USDC**, 4 trades, max drawdown 1.33%,
win rate 100%, guardrails compliant. Also robust across a wide parameter
plateau (window 30–60, rise 40–70 bps, trail 90–130 bps).
