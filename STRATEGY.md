# STRATEGY.md — how this bot decides

## The game

Each step sends one 15-minute candle per asset (ETH, SOL, RAY), quoted in BTC.
The bot starts with 1 BTC of paper money, may hold any mix, pays 0.3% per trade,
and every trade must be at least 20% of total holdings. Score = final BTC ×
(1 − worst drawdown). An entry with no filled trade ranks below every entry
that traded and takes no prize.

## What the practice window taught

On the dev window (2026-12-01..04) all three assets rose vs BTC (ETH +9.5%,
SOL +7.1%, RAY +9.9%) with small drawdowns — yet the baseline momentum bot
finished at 0.788 BTC. Why: 440 trades × 0.3% fee = 0.232 BTC burned on fees.
Fees, not direction, are the main enemy. And the whole window was flat for
~230 steps, then rallied in the last ~50: a bot that churns through the chop
arrives at the rally already bleeding.

## The strategy: low-turnover breakout follower

1. **Buy 30% of total holdings, only on a breakout.** Per asset, the close must
   sit more than 1% above its slow MA(10) with the fast MA(4) above the slow
   one. In chop the price oscillates around its MAs and never clears the 1%
   margin, so the bot stays flat and pays no fees. Three assets × 30% ≈ 90%
   invested, 10% cash buffer.
2. **Hold through noise.** A single down candle means nothing. The bot exits
   only on a confirmed breakdown: this close and the previous close both more
   than 1% below the slow MA. Then it sells 100%.
3. **Drawdown guard.** A simulated ledger tracks the BTC balance, positions and
   pending fills exactly like the replay (fills at the next candle's open, 0.3%
   fee, exact integer math). If equity drawdown from its peak exceeds 6%, it
   sells everything.
4. **No new buys after step 270 of 288.** A buy that late cannot exit before the
   final liquidation, so it risks a drop with no way out.
5. **Deterministic.** No randomness, no network, no clock. The same candles
   always produce the same decisions, so the two grading runs agree.

## Practice result (dev window, `grade-local --driver process`)

- Score **1.049 BTC** (baseline momentum: 0.621, hold: 1.000 but prize-ineligible)
- Final **1.068 BTC**, worst drawdown **1.78%**, 5 trades, 0.0045 BTC in fees
