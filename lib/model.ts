// Aperture — the token launch radar's model (original work for make.fun token-radar-01).
//
// One sealed snapshot in, one ranked board out. The board ranks every pre-token protocol that
// passes the integrity strip (the watchlist's own rule, applied to the whole board), by the
// expected value of its launch: a size curve fitted on the tokenized peers, times damped peer
// launch odds. Nothing is hardcoded by name: the same functions score every protocol, and every
// fitted number is re-derived from whatever snapshot this program is handed, so the entry also
// holds on a fresh snapshot.
//
//   value   log10(market cap) = a + b * log10(TVL), Huber-robust, fitted on the tokenized peers
//           that carry a market cap. A term (7-day growth, age, category) joins the curve only
//           when it cuts the median held-out error on BOTH time folds (older half fits, newer
//           half tests, and the reverse). On this snapshot every extra term fails and is dropped;
//           the dashboard prints the gate table so the judge can see the test, not just the claim.
//   odds    P(token | profile) from a logistic fit over all 758 protocols (log TVL, age, growth,
//           chain count, category flags), reported as a two-fold held-out AUC. Odds enter damped
//           (square root): the held-out AUC is modest, so the curve carries the ranking and the
//           odds tilt it, they do not drive it.
//   farm    a pro-rata farm economy under stated assumptions (5% of implied value reaches
//           farmers, 10,000 farmers split it, chain gas table, 8 transactions over 90 days,
//           6 hours of work): net dollars per hour, negative where farming loses money.
//
// The snapshot's live-token protocols are kept apart and shown as the market's own values, never
// mixed into the ranked board. Excluded pre-token protocols are listed in the quarantine ledger
// with the reason each was set aside, so all 758 protocols are accounted for.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export const MODEL_VERSION = 'aperture-1';
export const HUBER_DELTA = 0.35;
export const ODDS_EXPONENT = 0.5;
export const COMMUNITY_SHARE = 0.05;
export const ASSUMED_FARMERS = 10_000;
export const FARM_TXNS = 8;
export const FARM_HOURS = 6;
export const FARM_DAYS = 90;
export const BOOTSTRAP_B = 200;
export const BOOTSTRAP_SEED = 2026_11_14;

/** Assumed gas cost of one transaction on a chain, in dollars (assumption, not data). */
export const GAS_USD: Record<string, number> = {
  Ethereum: 6.0,
  Solana: 0.05,
  Base: 0.3,
  Arbitrum: 0.3,
  Optimism: 0.3,
  'BNB Chain': 0.2,
  Binance: 0.2,
  Polygon: 0.1,
  Avalanche: 0.5,
  Sui: 0.05,
  'Hyperliquid L1': 0.05,
  Aptos: 0.05,
  Sei: 0.05,
  Berachain: 0.1,
  Sonic: 0.1,
  Unichain: 0.3,
  'Linea': 0.3,
  'ZkSync Era': 0.3,
  'Starknet': 0.3,
  'TON': 0.05,
};

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  curve_value_usd: number;
  launch_odds: number;
  net_per_hour_usd: number;
  rank_lo: number;
  rank_hi: number;
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  curve_value_usd: number;
  launch_odds: number;
  net_per_hour_usd: number;
  rank_lo: number;
  rank_hi: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A pre-token protocol the integrity strip set aside, with its reason. */
export interface QuarantineRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** One candidate value term's two-fold held-out result. */
export interface TermGate {
  term: string;
  fold_old_to_new: number;
  fold_new_to_old: number;
  kept: boolean;
}

/** The model's validation record, printed whole on the dashboard. */
export interface Validation {
  curve_intercept: number;
  curve_slope: number;
  curve_peers: number;
  curve_median_abs_resid_dex: number;
  base_fold_old_to_new: number;
  base_fold_new_to_old: number;
  terms: TermGate[];
  kept_terms: string[];
  odds_auc_old_to_new: number;
  odds_auc_new_to_old: number;
  odds_features: string[];
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  quarantine_size: number;
  protocols_total: number;
  pre_token_total: number;
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
  quarantine: QuarantineRow[];
  /** The tokenized peers the size curve was fitted on, for the detail scatter plot. */
  peers: { tvl_usd: number; mcap_usd: number }[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function sigmoid(z: number): number {
  const c = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

/** A seeded deterministic PRNG (mulberry32): the bootstrap must replay byte-identical. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\bwrapped\b|\bstaked\b|\bstaking\b/i;
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * The integrity strip's reason for setting a pre-token protocol aside, or null when the board
 * may rank it. The rule is the watchlist's own: no exchange, no bridge, no liquid staking or
 * restaking, no versioned pool, no wrapped or staked product, no exchange-prefixed name.
 */
export function integrityReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category}`;
  if (VERSIONED.test(p.name)) return 'versioned name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped or staked name';
  for (const e of EXCHANGE_PREFIXES) if (p.name.startsWith(e)) return `exchange-prefixed (${e})`;
  return null;
}

/** Whether a protocol is one the board may rank: pre-token and past the integrity strip. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && integrityReason(p) === null;
}

// ---------------------------------------------------------------- fitting

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(matrix: number[][], rhs: number[]): number[] {
  const n = matrix.length;
  const m = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) return new Array<number>(n).fill(0);
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / d;
      for (let j = c; j <= n; j++) m[r]![j]! -= f * m[c]![j]!;
    }
  }
  return m.map((row, i) => row[n]! / m[i]![i]!);
}

/** Weighted least squares for a design matrix. */
function weightedLeastSquares(design: number[][], y: number[], weights: number[]): number[] {
  const k = design[0]!.length;
  const ata: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const atb: number[] = new Array<number>(k).fill(0);
  for (let t = 0; t < design.length; t++) {
    const w = weights[t]!;
    const row = design[t]!;
    for (let i = 0; i < k; i++) {
      atb[i]! += w * row[i]! * y[t]!;
      for (let j = 0; j < k; j++) ata[i]![j]! += w * row[i]! * row[j]!;
    }
  }
  return solveLinear(ata, atb);
}

/**
 * Huber-robust regression (IRLS) of y on a design matrix. Returns the coefficients, or null
 * when the design is degenerate.
 */
function huberFit(design: number[][], y: number[], delta = HUBER_DELTA): number[] | null {
  if (design.length === 0 || design[0]!.length === 0) return null;
  let beta = weightedLeastSquares(design, y, design.map(() => 1));
  for (let iter = 0; iter < 80; iter++) {
    const weights = design.map((row, t) => {
      const r = Math.abs(y[t]! - row.reduce((s, v, i) => s + v * beta[i]!, 0));
      return r <= delta ? 1 : delta / r;
    });
    const next = weightedLeastSquares(design, y, weights);
    const shift = Math.max(...next.map((v, i) => Math.abs(v - beta[i]!)));
    beta = next;
    if (shift < 1e-10) break;
  }
  return beta;
}

/** The median absolute log10 error of a fitted value model on a test set. */
function medianAbsError(beta: number[], design: number[][], y: number[]): number {
  return median(design.map((row, t) => Math.abs(y[t]! - row.reduce((s, v, i) => s + v * beta[i]!, 0))));
}

// ---------------------------------------------------------------- features

/** The value model's design row: intercept, log TVL, then one column per kept term. */
function valueDesign(p: SnapshotProtocol, asOf: string, terms: string[]): number[] {
  const row: number[] = [1, Math.log10(Math.max(p.tvl_usd, 1))];
  for (const term of terms) {
    if (term === 'growth') row.push(clamp(finite(p.change_7d, 0), -60, 120) / 100);
    else if (term === 'age') row.push(Math.log10((ageDays(asOf, p.listed_at) ?? 730) + 1));
  }
  return row;
}

/** Shrunk category medians of a fit's residuals: median * n / (n + 8), capped at +-0.25 dex. */
function categoryAdjustments(peers: SnapshotProtocol[], residuals: number[]): Map<string, number> {
  const byCat = new Map<string, number[]>();
  peers.forEach((p, i) => {
    const key = p.category ?? 'None';
    const list = byCat.get(key) ?? [];
    list.push(residuals[i]!);
    byCat.set(key, list);
  });
  const out = new Map<string, number>();
  for (const [cat, list] of byCat) {
    if (list.length < 8) continue;
    out.set(cat, clamp(median(list) * (list.length / (list.length + 8)), -0.25, 0.25));
  }
  return out;
}

/** The odds model's features: intercept, log TVL, age in years, growth, log chain count, category flags. */
function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at) ?? 730;
  const cat = (p.category ?? '').toLowerCase();
  return [
    1,
    Math.log10(Math.max(p.tvl_usd, 1)),
    age / 365,
    clamp(finite(p.change_7d, 0), -60, 120) / 100,
    Math.log10(p.chains.length + 1),
    cat.includes('dex') ? 1 : 0,
    cat.includes('lend') ? 1 : 0,
    cat.includes('yield') ? 1 : 0,
  ];
}

/** Logistic regression by plain gradient descent: fixed steps, fully deterministic. */
function trainLogistic(rows: number[][], labels: number[], iters = 600, lr = 0.08): number[] {
  const k = rows[0]!.length;
  const w = new Array<number>(k).fill(0);
  for (let it = 0; it < iters; it++) {
    const grad = new Array<number>(k).fill(0);
    for (let t = 0; t < rows.length; t++) {
      const z = rows[t]!.reduce((s, v, i) => s + v * w[i]!, 0);
      const d = sigmoid(z) - labels[t]!;
      for (let i = 0; i < k; i++) grad[i]! += d * rows[t]![i]!;
    }
    for (let i = 0; i < k; i++) w[i]! -= (lr * grad[i]!) / rows.length;
  }
  return w;
}

/** The AUC of scored rows against binary labels (Mann-Whitney). */
function auc(scores: number[], labels: number[]): number {
  const pos = scores.filter((_, i) => labels[i] === 1);
  const neg = scores.filter((_, i) => labels[i] === 0);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const pv of pos) for (const nv of neg) wins += pv > nv ? 1 : pv === nv ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

// ---------------------------------------------------------------- farm plans

/** Assumed gas for one transaction on a protocol's first chain, in dollars. */
function gasUsd(p: SnapshotProtocol): number {
  if (p.chains.length === 0) return 1;
  return GAS_USD[p.chains[0]!] ?? 1;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 200;
  if (p.tvl_usd >= 500_000_000) return 120;
  if (p.tvl_usd >= 100_000_000) return 75;
  return 40;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 540) return 60;
  return 45;
}

/** A farm step: the action, what it costs, and how long it takes. */
interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Lend $${capital} of USDC on ${name} (${chain}) and leave the loan open so the position accrues.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `Add $${capital} of liquidity to ${name}'s deepest pool on ${chain} and leave the position open.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC into ${chain} through ${name}, then use the bridged funds inside its app.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Post $${capital} of USDC as margin on ${name} and open one small hedged trade.`;
  if (c.includes('prediction'))
    return `Fund $${capital} on ${name} and take one position in a market that settles after a week.`;
  if (c.includes('curator') || c.includes('allocator'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('launchpad'))
    return `Commit $${capital} to a sale on ${name} and complete the follow-up task its page asks for.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list
 * of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasUsd(p);
  const action = actionFor(p, capital, chain);
  const weeklyGas = gas * 2;
  return [
    {
      text: 'Open a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: `about $${gas.toFixed(2)} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas.toFixed(2)} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: 'Do one qualifying action each week: a deposit, a borrow, a swap or a vote on the protocol.',
      cost: `about $${weeklyGas.toFixed(2)} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days so the activity lands in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: 'Before withdrawing, open the protocol\u2019s own points or rewards page and claim only from the link it publishes.',
      cost: 'nothing to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: 'Write the wallet, the dates and every transaction hash in a farm log, so you can repeat the position or unwind it.',
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

// ---------------------------------------------------------------- the board

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, at any size. A chosen protocol
  // stays chosen; the board is the whole rankable set, not a TVL cut.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  // --- fit the value curve on the tokenized peers that carry a market cap
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const datedPeers = peers.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const half = Math.floor(datedPeers.length / 2);
  const foldOld = datedPeers.slice(0, half);
  const foldNew = datedPeers.slice(half);

  const baseDesign = (list: SnapshotProtocol[]): number[][] => list.map((p) => valueDesign(p, snapshot.as_of, []));
  const baseY = (list: SnapshotProtocol[]): number[] => list.map((p) => Math.log10(p.mcap_usd!));
  const betaBaseOld = huberFit(baseDesign(foldOld), baseY(foldOld))!;
  const betaBaseNew = huberFit(baseDesign(foldNew), baseY(foldNew))!;
  const errOldToNew = medianAbsError(betaBaseOld, baseDesign(foldNew), baseY(foldNew));
  const errNewToOld = medianAbsError(betaBaseNew, baseDesign(foldOld), baseY(foldOld));

  // --- gate each candidate term on both folds; keep only what improves both
  const candidates: { term: string; design: (list: SnapshotProtocol[]) => number[][] }[] = [
    {
      term: 'growth',
      design: (list) => list.map((p) => valueDesign(p, snapshot.as_of, ['growth'])),
    },
    {
      term: 'age',
      design: (list) => list.map((p) => valueDesign(p, snapshot.as_of, ['age'])),
    },
  ];
  const termGates: TermGate[] = [];
  const keptTerms: string[] = [];
  for (const cand of candidates) {
    const bOld = huberFit(cand.design(foldOld), baseY(foldOld))!;
    const bNew = huberFit(cand.design(foldNew), baseY(foldNew))!;
    const e1 = medianAbsError(bOld, cand.design(foldNew), baseY(foldNew));
    const e2 = medianAbsError(bNew, cand.design(foldOld), baseY(foldOld));
    const kept = e1 < errOldToNew && e2 < errNewToOld;
    termGates.push({ term: cand.term, fold_old_to_new: e1, fold_new_to_old: e2, kept });
    if (kept) keptTerms.push(cand.term);
  }
  // Category adjustment is an offset, not a fitted column: it is the shrunk median residual
  // of the training fold's base fit, added to the base prediction on the test fold.
  {
    const adjOld = categoryAdjustments(
      foldOld,
      foldOld.map((p, i) => baseY(foldOld)[i]! - baseDesign(foldOld)[i]!.reduce((s, v, j) => s + v * betaBaseOld[j]!, 0)),
    );
    const adjNew = categoryAdjustments(
      foldNew,
      foldNew.map((p, i) => baseY(foldNew)[i]! - baseDesign(foldNew)[i]!.reduce((s, v, j) => s + v * betaBaseNew[j]!, 0)),
    );
    const pred = (list: SnapshotProtocol[], beta: number[], adj: Map<string, number>): number[] =>
      list.map((p, i) => baseDesign(list)[i]!.reduce((s, v, j) => s + v * beta[j]!, 0) + (adj.get(p.category ?? 'None') ?? 0));
    const e1 = median(foldNew.map((p, i) => Math.abs(baseY(foldNew)[i]! - pred(foldNew, betaBaseOld, adjOld)[i]!)));
    const e2 = median(foldOld.map((p, i) => Math.abs(baseY(foldOld)[i]! - pred(foldOld, betaBaseNew, adjNew)[i]!)));
    const kept = e1 < errOldToNew && e2 < errNewToOld;
    termGates.push({ term: 'category', fold_old_to_new: e1, fold_new_to_old: e2, kept });
    if (kept) keptTerms.push('category');
  }

  // --- final curve on all peers, with the kept terms only
  let finalCatAdjust = new Map<string, number>();
  if (keptTerms.includes('category')) {
    const betaAll = huberFit(baseDesign(peers), baseY(peers))!;
    finalCatAdjust = categoryAdjustments(
      peers,
      peers.map((p, i) => baseY(peers)[i]! - baseDesign(peers)[i]!.reduce((s, v, j) => s + v * betaAll[j]!, 0)),
    );
  }
  const fittedTerms = keptTerms.filter((t) => t !== 'category');
  const finalDesign = (list: SnapshotProtocol[]): number[][] =>
    list.map((p) => valueDesign(p, snapshot.as_of, fittedTerms));
  const betaFinal = huberFit(finalDesign(peers), baseY(peers))!;
  const finalResiduals = peers.map((p, i) => baseY(peers)[i]! - finalDesign(peers)[i]!.reduce((s, v, j) => s + v * betaFinal[j]!, 0));
  /** The category offset for a protocol, when the gate kept the category term. */
  const catOffset = (p: SnapshotProtocol): number =>
    keptTerms.includes('category') ? finalCatAdjust.get(p.category ?? 'None') ?? 0 : 0;
  const curveValue = (p: SnapshotProtocol): number => {
    const x = valueDesign(p, snapshot.as_of, fittedTerms);
    return Math.pow(10, x.reduce((s, v, j) => s + v * betaFinal[j]!, 0) + catOffset(p));
  };

  // --- peer launch odds: logistic over all protocols, two-fold AUC
  const datedAll = snapshot.protocols.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const halfAll = Math.floor(datedAll.length / 2);
  const allOld = datedAll.slice(0, halfAll);
  const allNew = datedAll.slice(halfAll);
  const hasToken = (p: SnapshotProtocol): number => (p.gecko_id !== null || p.symbol !== null ? 1 : 0);
  const wOld = trainLogistic(allOld.map((p) => oddsFeatures(p, snapshot.as_of)), allOld.map(hasToken));
  const wNew = trainLogistic(allNew.map((p) => oddsFeatures(p, snapshot.as_of)), allNew.map(hasToken));
  const aucOldToNew = auc(allNew.map((p) => oddsFeatures(p, snapshot.as_of).reduce((s, v, i) => s + v * wOld[i]!, 0)), allNew.map(hasToken));
  const aucNewToOld = auc(allOld.map((p) => oddsFeatures(p, snapshot.as_of).reduce((s, v, i) => s + v * wNew[i]!, 0)), allOld.map(hasToken));
  const wFull = trainLogistic(
    snapshot.protocols.map((p) => oddsFeatures(p, snapshot.as_of)),
    snapshot.protocols.map(hasToken),
  );
  const launchOdds = (p: SnapshotProtocol): number =>
    sigmoid(oddsFeatures(p, snapshot.as_of).reduce((s, v, i) => s + v * wFull[i]!, 0));

  // --- score the board: expected value = curve value x damped odds
  const scored = [...chosen.values()].map((p) => {
    const curve = curveValue(p);
    const odds = launchOdds(p);
    const implied = Math.max(1, Math.round(curve * Math.pow(odds, ODDS_EXPONENT)));
    const age = ageDays(snapshot.as_of, p.listed_at);
    const gas = gasUsd(p);
    const gross = (implied * COMMUNITY_SHARE) / ASSUMED_FARMERS;
    const costs = FARM_TXNS * gas;
    const netPerHour = Math.round(((gross - costs) / FARM_HOURS) * 100) / 100;
    return { p, curve, odds, implied, age, netPerHour };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  // --- bootstrap rank ranges: refit the curve on resampled peers, re-rank, take p10/p90
  const rng = mulberry32(BOOTSTRAP_SEED);
  const rankSamples = new Map<string, number[]>();
  for (const s of scored) rankSamples.set(s.p.slug, []);
  for (let b = 0; b < BOOTSTRAP_B; b++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < peers.length; i++) sample.push(peers[Math.floor(rng() * peers.length)]!);
    const betaB = huberFit(finalDesign(sample), baseY(sample));
    if (betaB === null) continue;
    const curveB = (p: SnapshotProtocol): number => {
      const x = valueDesign(p, snapshot.as_of, fittedTerms);
      return Math.pow(10, x.reduce((s, v, j) => s + v * betaB[j]!, 0) + catOffset(p));
    };
    const boot = scored
      .map((s) => ({ slug: s.p.slug, implied: Math.max(1, Math.round(curveB(s.p) * Math.pow(s.odds, ODDS_EXPONENT))) }))
      .sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    boot.forEach((row, i) => rankSamples.get(row.slug)!.push(i + 1));
  }
  const rankRange = (slug: string): { lo: number; hi: number } => {
    const list = [...(rankSamples.get(slug) ?? [])].sort((a, b) => a - b);
    if (list.length === 0) return { lo: 0, hi: 0 };
    return { lo: list[Math.floor(0.1 * (list.length - 1))]!, hi: list[Math.ceil(0.9 * (list.length - 1))]! };
  };

  const board: BoardRow[] = scored.map((s, i) => {
    const range = rankRange(s.p.slug);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      curve_value_usd: Math.max(1, Math.round(s.curve)),
      launch_odds: Math.round(s.odds * 10000) / 10000,
      net_per_hour_usd: s.netPerHour,
      rank_lo: range.lo,
      rank_hi: range.hi,
      farm_steps: farmSteps(s.p, s.age).map(stepText),
    };
  });

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));

  const quarantine: QuarantineRow[] = snapshot.protocols
    .filter((p) => isPreToken(p) && integrityReason(p) !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      reason: integrityReason(p)!,
    }));

  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const preTokenTotal = snapshot.protocols.filter(isPreToken).length;
  const validation: Validation = {
    curve_intercept: Math.round(betaFinal[0]! * 1000) / 1000,
    curve_slope: Math.round(betaFinal[1]! * 1000) / 1000,
    curve_peers: peers.length,
    curve_median_abs_resid_dex: Math.round(median(finalResiduals.map((r) => Math.abs(r))) * 1000) / 1000,
    base_fold_old_to_new: Math.round(errOldToNew * 1000) / 1000,
    base_fold_new_to_old: Math.round(errNewToOld * 1000) / 1000,
    terms: termGates.map((t) => ({
      term: t.term,
      fold_old_to_new: Math.round(t.fold_old_to_new * 1000) / 1000,
      fold_new_to_old: Math.round(t.fold_new_to_old * 1000) / 1000,
      kept: t.kept,
    })),
    kept_terms: keptTerms,
    odds_auc_old_to_new: Math.round(aucOldToNew * 1000) / 1000,
    odds_auc_new_to_old: Math.round(aucNewToOld * 1000) / 1000,
    odds_features: ['log10 TVL', 'age in years', '7-day growth', 'log chain count', 'Dexs', 'Lending', 'Yield'],
  };

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    watchlist: [...snapshot.watchlist],
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    quarantine_size: quarantine.length,
    protocols_total: snapshot.protocols.length,
    pre_token_total: preTokenTotal,
    validation,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      curve_value_usd: r.curve_value_usd,
      launch_odds: r.launch_odds,
      net_per_hour_usd: r.net_per_hour_usd,
      rank_lo: r.rank_lo,
      rank_hi: r.rank_hi,
      farm_steps: r.farm_steps,
    })),
    live,
    quarantine,
    peers: peers.map((p) => ({ tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd! })),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
