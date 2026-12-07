# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/akdeaso/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/akdeaso/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Aperture — a token launch radar.** Given a sealed snapshot of every protocol DefiLlama tracks, it finds the ones that record no token, are not a wrapped, staked or bridged product of one that trades, and ranks them by what their launch would be worth — then shows a reader how to farm each one.

## Method

Model version `aperture-3`. Every figure below is printed by `main.ts` on the kit's snapshot and shown on the dashboard's Method page; none is an in-sample fit unless it says so.

- **Value: a size curve fitted on the peers.** Huber-robust (δ = 0.35), fitted at run time on the 128 tokenized protocols that carry a market cap. On this snapshot the kept curve is `log10(market cap) = 4.059 + 0.384 · log10(TVL) + 0.552 · (log10 TVL − 7.5) · (age share − 0.5) + 0.962 · family share`, where age share is days since listing ÷ 1,500, capped at 1, and family share is the share of a protocol's brand family's TVL that its sibling products hold (0 for a protocol that stands alone): a small product of a large family is priced on more than its own TVL.
- **Term gate: every extra term must earn its place three times.** Twelve candidates (7-day growth, age, chain count, TVL per chain, curvature, TVL × age, growth × age, chains × TVL, family share, family size, chain-named, a shrunk category offset) are each fitted on one fold and tested on the other: older half → newer half, the reverse, and a seeded random half split. A term joins only when it cuts the median held-out error on all three; terms join one at a time and the rest are retested against the curve as it then stands. On this snapshot TVL × age passes in round 1 and family share in round 2; nothing passes in round 3.

  | Median held-out error (dex) | old → new | new → old | random halves |
  | --- | --- | --- | --- |
  | base curve | 0.475 | 0.570 | 0.573 |
  | kept curve (base + TVL × age + family share) | 0.349 | 0.412 | 0.553 |

  Stress test, reported and not used to pick anything: on 20 further seeded random halves the kept curve averages 0.554 dex against the base curve's 0.567 and is the better of the two on 15 of 20.
- **Odds: launch odds from the peers' record.** A ridge logistic `P(record carries a token | profile)` over all 758 protocols: log TVL, TVL per chain, age (capped share and buckets), winsorized 7-day growth (signed and absolute), chain count, name shape, brand family size, whether sibling products record a token, category rate × TVL, TVL × age — and, new in aperture-3, chain identity: the token rate of the protocol's weakest chain (shrunk), whether it is named after a chain, and whether it lives alone on a chain few protocols touch. The two chain-rate columns of aperture-2 are gone, replaced by the weakest chain's rate alone. A brand family is the protocols sharing the first word of a name or the head of a slug, derived from the snapshot; no name is listed in the code. Every encoder is learned on the fitting fold only.

  | Held-out AUC | old → new | new → old | random halves |
  | --- | --- | --- | --- |
  | strict (sibling labels from the fitting fold only) | 0.821 | 0.811 | 0.840 |
  | previous set (aperture-2), same strict checks | 0.787 | 0.779 | 0.829 |
  | leave-one-out siblings (weights from the fitting fold; sibling labels from every other protocol, never its own) | 0.861 | 0.821 | 0.855 |

  The board's odds are cross-fitted in 5 folds, so the fit that scores a protocol never trained on it (AUC 0.846 over all 758). Odds enter damped (√odds): the curve carries the ranking and the odds tilt it.

  Confirmation folds — checks that took no part in choosing the features (strict AUC, previous set vs this set): inner quarter fits, outer tests 0.855 → 0.871; outer fits, inner quarter tests 0.716 → 0.744; even/odd listing order 0.791 → 0.815; 12 random halves 0.811 → 0.827. The dashboard also prints a one-group-out ablation and a calibration table: cross-fitted board odds in five equal bins predict 0.126 / 0.310 / 0.553 / 0.809 / 0.965 against observed token shares of 0.132 / 0.355 / 0.523 / 0.789 / 0.941.
- **Farm economics, stated as assumptions:** 5% of implied value reaches farmers, 10,000 farmers split it pro-rata, 8 transactions over 90 days, 6 hours of work, a per-chain gas table. Net $/h is negative where farming loses money at that split.
- **Integrity strip:** exchanges, bridges, liquid staking/restaking, versioned pools, wrapped/staked products and exchange-prefixed names never reach the board — the 144 set aside are listed in the dashboard's ledger with their reason, so all 758 protocols are accounted for.
- **Rank ranges:** 200 seeded bootstrap refits of the kept curve give each rank a 10th–90th percentile range.

The board ranks 198 protocols (the 40-protocol watchlist plus every other rankable pre-token protocol). Implied value is this entry's own claim, never make.fun's.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to the kit's input/snapshot.json>
```

Then open `out/dashboard/index.html` — the board, a detail view for every protocol (size-curve scatter at its own age, value waterfall, the inputs the model read, farm plan), the live-token view, the 758-protocol ledger and the method page. No network, no build step: Node 22, standard library only. Two runs write the same bytes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
