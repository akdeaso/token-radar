# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/akdeaso/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/akdeaso/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Aperture — a token launch radar.** Given a sealed snapshot of every protocol DefiLlama tracks, it finds the ones that record no token, are not a wrapped, staked or bridged product of one that trades, and ranks them by what their launch would be worth — then shows a reader how to farm each one.

## Method

- **Value: a size curve fitted on the peers.** `log10(market cap) = a + b · log10(TVL)`, Huber-robust, fitted at run time on the tokenized protocols that carry a market cap. On this snapshot: `a = 3.185`, `b = 0.504` on 128 peers, median held-out error 0.48 / 0.57 dex across the two time folds.
- **Term gate: every extra term must earn its place twice.** 7-day growth, age and category adjustments are each fitted on one time fold and tested on the other, both ways round, and join the curve only when they cut the median held-out error on both folds. On this snapshot none of them does — so the value is the curve alone, and the dashboard prints the gate table instead of hiding it.
- **Odds: launch odds from the peers' record.** A logistic `P(token | profile)` over all 758 protocols (log TVL, age, growth, chain count, category flags), held-out AUC 0.60 / 0.71. Odds enter damped (√odds): the signal is modest, so the curve carries the ranking and the odds tilt it.
- **Farm economics, stated as assumptions:** 5% of implied value reaches farmers, 10,000 farmers split it pro-rata, 8 transactions over 90 days, 6 hours of work, a per-chain gas table. Net $/h is negative where farming loses money at that split.
- **Integrity strip:** exchanges, bridges, liquid staking/restaking, versioned pools, wrapped/staked products and exchange-prefixed names never reach the board — the 144 set aside are listed in the dashboard's ledger with their reason, so all 758 protocols are accounted for.
- **Rank ranges:** 200 seeded bootstrap refits of the curve give each rank a 10th–90th percentile range.

The board ranks 198 protocols (the 40-protocol watchlist plus every other rankable pre-token protocol). Implied value is this entry's own claim, never make.fun's.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to the kit's input/snapshot.json>
```

Then open `out/dashboard/index.html` — the board, a detail view for every protocol (size-curve scatter, value waterfall, farm plan), the live-token view, the 758-protocol ledger and the method page. No network, no build step: Node 22, standard library only. Two runs write the same bytes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
