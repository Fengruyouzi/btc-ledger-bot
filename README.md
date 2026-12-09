# btc-ledger-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Fengruyouzi/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Fengruyouzi/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A low-turnover trend-following trading bot for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC" bounty. It buys ETH, SOL and RAY against BTC only on confirmed breakouts (close > slow MA by 1%), holds through noise, and exits on confirmed breakdowns or a 6% equity drawdown. Practice score 1.049 BTC on the Dec 1–4 dev window (baseline momentum: 0.621). See [STRATEGY.md](STRATEGY.md) for how it decides.

## Run it

```sh
node main.ts
```

Reads one 15-minute candle per line on stdin (JSON, quoted in BTC) and answers one JSON decision per line: `{"action":"hold"}` or `{"action":"buy","pct":30}` or `{"action":"sell","pct":100}`. Needs Node 22.18 or later. No dependencies, no network, no randomness.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gmery7nx&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
