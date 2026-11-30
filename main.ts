// Breakout Rider — a long-only cbBTC swing bot for make.fun btc-race-24h-20261130-0200.
//
// Idea (original design): ride intraday rallies and sit out the chop.
//   * Entry: the close prints a new high over the last WINDOW closes AND the
//     rise from the window's low is at least RISE_BPS — i.e. the market has
//     just pushed to fresh highs with real momentum behind it, not a flat
//     drift. Full size, one position at a time.
//   * Exit: whichever comes first — a take-profit at TARGET_BPS above the
//     actual fill price, a hard stop at STOP_BPS below it, or a trailing
//     stop TRAIL_BPS under the best close seen since entry (lets a strong
//     rally run, cuts a faded one quickly).
//   * A full round trip costs ~26 bps (4 fee + 2 slippage + ~7 impact each
//     way at full size), so entries only fire on moves of 60+ bps and exits
//     target 160 bps — every trade must clear the cost hurdle by a margin.
// Determinism: every decision is a pure function of the bars seen so far.
// No clock, no environment, no randomness; the seed from hello is unused
// because the bot needs no randomness at all.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";

// ---- strategy parameters (basis points unless noted) -----------------------
const WINDOW = 45; // rolling window, in 1-minute bars, for the high/low range
const RISE_BPS = 60; // min rise from window low to window high to enter
const TARGET_BPS = 160; // take profit above the fill price
const STOP_BPS = 100; // hard stop below the fill price
const TRAIL_BPS = 110; // trailing stop under the best close since entry
const MAX_SLIPPAGE_BPS = 150; // guard vs a gap at the next open (costs ~9 bps)

// ---- bot state ---------------------------------------------------------------
const closes: bigint[] = []; // every close seen, oldest first
let entryPrice: bigint | null = null; // fill price of the open position
let runMax: bigint | null = null; // best close since entry

/** Whole-bps comparison helpers on raw integer prices (no floats anywhere). */
function atLeast(price: bigint, ref: bigint, bps: number): boolean {
  return price * 10000n >= ref * BigInt(10000 + bps);
}
function atMost(price: bigint, ref: bigint, bps: number): boolean {
  return price * 10000n <= ref * BigInt(10000 - bps);
}

/** Fold the batch's fills into our entry tracking (exact fill prices). */
function noteFills(batch: Batch): void {
  for (const f of batch.fills) {
    if (f.symbol !== SYMBOL || f.status !== "filled") continue;
    if (f.side === "buy") {
      entryPrice = BigInt(f.price);
      runMax = BigInt(f.price);
    }
  }
}

/** Entry test on the latest close: fresh WINDOW-bar high + real rise. */
function breakoutNow(close: bigint): boolean {
  if (closes.length < WINDOW) return false;
  const win = closes.slice(closes.length - WINDOW);
  let hi = win[0]!;
  let lo = win[0]!;
  for (const c of win) {
    if (c > hi) hi = c;
    if (c < lo) lo = c;
  }
  if (close < hi) return false; // must print the window high
  return atLeast(close, lo, RISE_BPS); // ... after a rise of RISE_BPS or more
}

/** Exit test while long: target, hard stop, or trailing stop. */
function exitNow(close: bigint): boolean {
  if (entryPrice === null || runMax === null) return false;
  if (close > runMax) runMax = close;
  if (atLeast(close, entryPrice, TARGET_BPS)) return true;
  if (atMost(close, entryPrice, STOP_BPS)) return true;
  if (atMost(close, runMax, TRAIL_BPS)) return true;
  return false;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    noteFills(batch);
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined || state.warmingUp) return [];
    const close = BigInt(bar.c);
    closes.push(close);

    const held = state.positions.get(SYMBOL);
    if (held !== undefined && held.qty > 0n) {
      // Long: hold the position unless an exit rule fires.
      if (entryPrice === null) {
        // Defensive: a position we did not open this run (should not happen
        // on a fresh replay) — anchor on its cost basis and keep riding it.
        entryPrice = (held.cost * 10n ** 7n) / held.qty;
        runMax = entryPrice;
      }
      if (exitNow(close)) {
        entryPrice = null;
        runMax = null;
        return [
          {
            side: "sell",
            symbol: SYMBOL,
            qty: held.qty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }

    // Flat: a fill may have closed the last trade on this batch.
    entryPrice = null;
    runMax = null;
    if (breakoutNow(close) && state.cash > 0n) {
      return [
        {
          side: "buy",
          symbol: SYMBOL,
          notional_quote_units: state.cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  },
});
