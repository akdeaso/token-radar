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
//           that carry a market cap. A term (growth, age, chains, curvature, TVL x age, the share
//           of its brand family's TVL that sibling products hold, a chain-named brand, a category
//           offset, ...) joins the curve only when it cuts the median held-out error on THREE
//           checks at once: older half fits and newer half tests, the reverse, and a seeded random
//           half split. Terms join one at a time (forward stepwise), each tested against the curve
//           as it then stands. The dashboard prints the whole gate table and a 20-split stress test.
//   odds    P(token | profile) from a ridge logistic fit over every protocol: size, age, growth,
//           chains, name shape, the protocol's brand family (do its sibling products record a
//           token?), and its chain identity (is it named after a chain, does it live alone on a
//           small chain, what is the token rate of its weakest chain). Every label-reading encoder
//           is learned on the fitting fold only. Reported as held-out AUC on the two time folds
//           and on random halves, strict (sibling labels from the fitting fold only) and
//           leave-one-out, with an ablation of every feature group and a set of confirmation folds
//           that took no part in choosing the features. The board's odds are cross-fitted: no
//           protocol's own label trains the fit that scores it. Odds enter damped (square root).
//   farm    a pro-rata farm economy under stated assumptions (5% of implied value reaches
//           farmers, 10,000 farmers split it, chain gas table, 8 transactions over 90 days,
//           6 hours of work): net dollars per hour, negative where farming loses money.
//
// The snapshot's live-token protocols are kept apart and shown as the market's own values, never
// mixed into the ranked board. Excluded pre-token protocols are listed in the quarantine ledger
// with the reason each was set aside, so every protocol of the snapshot is accounted for.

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
export const MODEL_VERSION = 'aperture-3';
export const HUBER_DELTA = 0.35;
export const ODDS_EXPONENT = 0.5;
export const ODDS_RIDGE = 3;
export const ODDS_CROSSFIT_FOLDS = 5;
export const GATE_SEED = 2026_12_07;
export const STRESS_SPLITS = 20;
export const CONFIRM_SPLITS = 12;
export const TVL_PIVOT = 7.5;
export const AGE_CAP_DAYS = 1500;
/** A chain "few protocols touch": at most this many of the snapshot's protocols list it. */
export const HOME_CHAIN_MAX = 6;
/** Shrinkage (pseudo-count) of a chain's and a category's token rate toward the base rate. */
export const CHAIN_RATE_SHRINK = 30;
export const CATEGORY_RATE_SHRINK = 6;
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

/** The dashboard's view of one ranked protocol. */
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
  /** Other protocols of the same brand family in the snapshot, and how many of them record a token. */
  siblings: number;
  sibling_tokens: number;
  /** The share of the brand family's snapshot TVL that the protocol's sibling products hold (0 = it stands alone). */
  family_share: number;
  /** Whether the protocol is named after a chain, and whether it lives alone on a chain few protocols touch. */
  chain_named: boolean;
  home_chain: boolean;
  /** The fitted curve at this protocol's own profile: log10(value) at each of `curve_grid`'s TVLs. */
  curve_pts: number[];
  farm_steps: string[];
}

/** One row of board.json: the dashboard's row plus the snapshot's token fields. */
export interface BoardRow extends RadarRow {
  mcap_usd: number | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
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

/** One candidate value term's held-out result on the three checks, against the curve it was added to. */
export interface TermGate {
  term: string;
  /** The stepwise round (1 = tested against the base curve) and what the curve held then. */
  round: number;
  against: string;
  fold_old_to_new: number;
  fold_new_to_old: number;
  fold_random: number;
  /** Whether it beat the standing curve on all three checks; `kept` is the round's best passer. */
  passed: boolean;
  kept: boolean;
}

/** A held-out AUC on the three checks: older fits newer, newer fits older, seeded random halves. */
export interface AucChecks {
  old_to_new: number;
  new_to_old: number;
  random: number;
}

/** The model's validation record, printed whole on the dashboard. */
export interface Validation {
  curve_intercept: number;
  curve_slope: number;
  curve_coefs: { term: string; label: string; coef: number }[];
  curve_formula: string;
  curve_peers: number;
  curve_median_abs_resid_dex: number;
  base_fold_old_to_new: number;
  base_fold_new_to_old: number;
  base_fold_random: number;
  model_fold_old_to_new: number;
  model_fold_new_to_old: number;
  model_fold_random: number;
  /** The kept curve against the base curve on many seeded random half splits: the honest stress test. */
  stress: { splits: number; base_mean: number; model_mean: number; model_wins: number };
  terms: TermGate[];
  kept_terms: string[];
  /** Strict held-out AUC: sibling labels come from the fitting fold only. */
  odds_auc_old_to_new: number;
  odds_auc_new_to_old: number;
  odds_auc_random: number;
  /** Leave-one-out AUC: weights from the fitting fold, sibling labels from every other protocol. */
  odds_auc_loo_old_to_new: number;
  odds_auc_loo_new_to_old: number;
  odds_auc_loo_random: number;
  /** The AUC of the cross-fitted odds the board uses, over every protocol. */
  odds_auc_crossfit: number;
  odds_features: string[];
  /** The previous release's feature set (aperture-2), refitted here on the same strict checks. */
  odds_previous: AucChecks;
  /** Strict AUC with one feature group left out: what each group is worth, held out. */
  odds_ablation: ({ group: string } & AucChecks)[];
  /** Strict AUC on folds that took no part in choosing the features: previous set against this one. */
  odds_confirm: { check: string; previous: number; model: number }[];
  /** The cross-fitted board odds in five equal bins: mean predicted odds against the observed token share. */
  odds_calibration: { n: number; predicted: number; observed: number }[];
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
  /** The log10(TVL) positions every row's `curve_pts` is evaluated at. */
  curve_grid: number[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

// ---------------------------------------------------------------- small numerics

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

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function sigmoid(z: number): number {
  const c = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

function logit(x: number): number {
  return Math.log(x / (1 - x));
}

function dot(row: number[], beta: number[]): number {
  let s = 0;
  for (let i = 0; i < row.length; i++) s += row[i]! * beta[i]!;
  return s;
}

function logTvl(p: SnapshotProtocol): number {
  return Math.log10(Math.max(p.tvl_usd, 1));
}

function bySlug(a: SnapshotProtocol, b: SnapshotProtocol): number {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** A seeded deterministic PRNG (mulberry32): every split and resample must replay byte-identical. */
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

// ---------------------------------------------------------------- the integrity strip

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\bwrapped\b|\bstaked\b|\bstaking\b/i;
const GENERIC_SUFFIX = /\b(finance|protocol|swap|dao|network|exchange|labs|capital)\b/i;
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

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting; zeros when singular. */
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
 * when there is nothing to fit.
 */
function huberFit(design: number[][], y: number[], delta = HUBER_DELTA): number[] | null {
  if (design.length === 0 || design[0]!.length === 0) return null;
  let beta = weightedLeastSquares(design, y, design.map(() => 1));
  for (let iter = 0; iter < 80; iter++) {
    const weights = design.map((row, t) => {
      const r = Math.abs(y[t]! - dot(row, beta));
      return r <= delta ? 1 : delta / r;
    });
    const next = weightedLeastSquares(design, y, weights);
    const shift = Math.max(...next.map((v, i) => Math.abs(v - beta[i]!)));
    beta = next;
    if (shift < 1e-10) break;
  }
  return beta;
}

/** Ridge logistic regression by Newton's method: deterministic, the intercept unpenalized. */
function ridgeLogistic(rows: number[][], labels: number[], ridge: number): number[] {
  const k = rows[0]!.length;
  const w = new Array<number>(k).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    const hess: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const grad = new Array<number>(k).fill(0);
    for (let t = 0; t < rows.length; t++) {
      const row = rows[t]!;
      const prob = sigmoid(dot(row, w));
      const d = prob - labels[t]!;
      const curv = Math.max(prob * (1 - prob), 1e-6);
      for (let i = 0; i < k; i++) {
        grad[i]! += d * row[i]!;
        for (let j = 0; j < k; j++) hess[i]![j]! += curv * row[i]! * row[j]!;
      }
    }
    for (let i = 1; i < k; i++) {
      grad[i]! += ridge * w[i]!;
      hess[i]![i]! += ridge;
    }
    hess[0]![0]! += 1e-9;
    const step = solveLinear(hess, grad);
    let moved = 0;
    for (let i = 0; i < k; i++) {
      w[i]! -= step[i]!;
      moved = Math.max(moved, Math.abs(step[i]!));
    }
    if (moved < 1e-9) break;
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

// ---------------------------------------------------------------- folds

/** Order by listing date, then slug: the time folds must not depend on the input's order. */
function byListing(a: SnapshotProtocol, b: SnapshotProtocol): number {
  if (a.listed_at! !== b.listed_at!) return a.listed_at! < b.listed_at! ? -1 : 1;
  return bySlug(a, b);
}

/** A seeded random half split of a list (order-independent: the list is sorted by slug first). */
function randomHalves(list: SnapshotProtocol[], seed: number): [SnapshotProtocol[], SnapshotProtocol[]] {
  const rng = mulberry32(seed);
  const keyed = [...list]
    .sort(bySlug)
    .map((p) => ({ p, k: rng() }))
    .sort((a, b) => a.k - b.k || bySlug(a.p, b.p))
    .map((e) => e.p);
  const half = Math.floor(keyed.length / 2);
  return [keyed.slice(0, half), keyed.slice(half)];
}

/** The dated protocols of a list in listing order, cut into an older and a newer half. */
function timeHalves(list: SnapshotProtocol[]): { dated: SnapshotProtocol[]; older: SnapshotProtocol[]; newer: SnapshotProtocol[] } {
  const dated = list.filter((p) => p.listed_at !== null).sort(byListing);
  const half = Math.floor(dated.length / 2);
  return { dated, older: dated.slice(0, half), newer: dated.slice(half) };
}

// ---------------------------------------------------------------- the snapshot's structure
//
// Three things are read off the whole snapshot before anything is fitted. None of them reads a
// label (a token, a market cap): they are counts and TVL sums of the protocols' own names, slugs
// and chain lists, so a held-out fold may use them without lending the fit an answer.

/** Whether a protocol's record carries a token: the odds model's label. */
function hasToken(p: SnapshotProtocol): number {
  return p.gecko_id !== null || p.symbol !== null ? 1 : 0;
}

/** A word reduced to lowercase letters and digits. */
function bare(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** The first word of a protocol's name that survives `bare`, or the empty string. */
function nameHead(p: SnapshotProtocol): string {
  for (const w of p.name.trim().split(/\s+/)) {
    const b = bare(w);
    if (b.length > 0) return b;
  }
  return '';
}

/** A chain's first word: "Hyperliquid L1" and "Polygon zkEVM" read as their brand. */
function chainWord(chain: string): string {
  return bare(chain.trim().split(/\s+/)[0] ?? '');
}

/**
 * A protocol's brand-family keys: the first word of its name and the head of its slug. Products
 * of one brand share them, whatever the brand is; no name is listed anywhere.
 */
function familyKeys(p: SnapshotProtocol): string[] {
  return [`n:${bare(p.name.trim().split(/\s+/)[0] ?? '')}`, `s:${p.slug.split('-')[0] ?? ''}`];
}

/** A count of protocols and of token-recording ones, per group key. */
type Tally = Map<string, { n: number; tokens: number }>;

function tallyAdd(tally: Tally, key: string, token: number): void {
  const e = tally.get(key) ?? { n: 0, tokens: 0 };
  e.n += 1;
  e.tokens += token;
  tally.set(key, e);
}

/** The family tally of a list of protocols: this one DOES read labels, so it is built per fold. */
function familyTally(list: SnapshotProtocol[]): Tally {
  const tally: Tally = new Map();
  for (const p of list) for (const key of familyKeys(p)) tallyAdd(tally, key, hasToken(p));
  return tally;
}

/**
 * A protocol's siblings in a tally: its larger family, never counting the protocol itself when
 * the tally holds it. A protocol's own label is therefore never part of its own feature.
 */
function siblingsOf(p: SnapshotProtocol, tally: Tally, holdsSelf: boolean): { n: number; tokens: number } {
  let n = 0;
  let tokens = 0;
  for (const key of familyKeys(p)) {
    const e = tally.get(key);
    if (e === undefined) continue;
    const others = e.n - (holdsSelf ? 1 : 0);
    if (others > n) {
      n = others;
      tokens = e.tokens - (holdsSelf ? hasToken(p) : 0);
    }
  }
  return { n, tokens };
}

/** The label-free structure of a snapshot: family sizes, family TVL, and how many protocols list each chain. */
export interface Structure {
  asOf: string;
  /** Family tally of the whole snapshot, read for SIZE only where a fold is held out. */
  brand: Tally;
  familyTvl: Map<string, number>;
  chainListings: Map<string, number>;
}

export function readStructure(snapshot: Snapshot): Structure {
  const familyTvl = new Map<string, number>();
  const chainListings = new Map<string, number>();
  for (const p of snapshot.protocols) {
    for (const key of familyKeys(p)) familyTvl.set(key, (familyTvl.get(key) ?? 0) + p.tvl_usd);
    for (const chain of p.chains) {
      const w = chainWord(chain);
      if (w.length >= 3) chainListings.set(w, (chainListings.get(w) ?? 0) + 1);
    }
  }
  return { asOf: snapshot.as_of, brand: familyTally(snapshot.protocols), familyTvl, chainListings };
}

/** How many other protocols share the protocol's brand family. */
function familySize(p: SnapshotProtocol, st: Structure): number {
  return siblingsOf(p, st.brand, true).n;
}

/**
 * The share of the brand family's snapshot TVL that the protocol's SIBLING products hold: 0 for a
 * protocol that stands alone, near 1 for a small product of a large family. A token belongs to
 * the whole brand, so a product's own TVL understates what the token is priced on.
 */
export function familyShare(p: SnapshotProtocol, st: Structure): number {
  let family = p.tvl_usd;
  for (const key of familyKeys(p)) family = Math.max(family, st.familyTvl.get(key) ?? 0);
  return 1 - p.tvl_usd / Math.max(family, 1);
}

/** How many chain listings in the snapshot carry the first word of the protocol's name: 0 unless it is named after a chain. */
function chainNamedListings(p: SnapshotProtocol, st: Structure): number {
  return st.chainListings.get(nameHead(p)) ?? 0;
}

/** Whether the protocol lives on exactly one chain, and that chain is one few protocols touch. */
function onHomeChain(p: SnapshotProtocol, st: Structure): boolean {
  return p.chains.length === 1 && (st.chainListings.get(chainWord(p.chains[0]!)) ?? 0) <= HOME_CHAIN_MAX;
}

/** Age as a 0..1 share of the cap; a protocol with no listing date is read as the oldest. */
function ageShare(p: SnapshotProtocol, asOf: string): number {
  return Math.min(ageDays(asOf, p.listed_at) ?? AGE_CAP_DAYS, AGE_CAP_DAYS) / AGE_CAP_DAYS;
}

// ---------------------------------------------------------------- the value curve

/** A candidate term of the value curve: its column, given the protocol and the log10 TVL to read it at. */
interface ValueTerm {
  term: string;
  label: string;
  column: (p: SnapshotProtocol, x: number, st: Structure) => number;
}

/**
 * The value curve's candidate terms, in the order the gate tries them, with the label the page
 * prints. `category` is the one term that is not a column: a shrunk median residual per category.
 */
const VALUE_COLUMNS: ValueTerm[] = [
  { term: 'growth', label: '7-day growth', column: (p) => clamp(finite(p.change_7d, 0), -60, 120) / 100 },
  { term: 'age', label: 'log10(age in days + 1)', column: (p, _x, st) => Math.log10((ageDays(st.asOf, p.listed_at) ?? 730) + 1) },
  { term: 'chains', label: 'log10(chain count + 1)', column: (p) => Math.log10(p.chains.length + 1) },
  { term: 'tvl_per_chain', label: 'log10(TVL per chain)', column: (p, x) => x - Math.log10(Math.max(1, p.chains.length)) },
  { term: 'curvature', label: '(log10 TVL − 7.5)²', column: (_p, x) => (x - TVL_PIVOT) * (x - TVL_PIVOT) },
  { term: 'tvl_x_age', label: '(log10 TVL − 7.5) × (age share − 0.5)', column: (p, x, st) => (x - TVL_PIVOT) * (ageShare(p, st.asOf) - 0.5) },
  { term: 'growth_x_age', label: '7-day growth × (age share − 0.5)', column: (p, _x, st) => (clamp(finite(p.change_7d, 0), -60, 120) / 100) * (ageShare(p, st.asOf) - 0.5) },
  { term: 'chains_x_tvl', label: '(log10(chain count + 1) − 0.4) × (log10 TVL − 7.5)', column: (p, x) => (Math.log10(p.chains.length + 1) - 0.4) * (x - TVL_PIVOT) },
  { term: 'family_share', label: 'family share (siblings’ part of the brand family’s TVL)', column: (p, _x, st) => familyShare(p, st) },
  { term: 'family_size', label: 'log2(brand family size + 1)', column: (p, _x, st) => Math.log2(familySize(p, st) + 1) },
  { term: 'chain_named', label: 'log2(chain listings of the name’s first word + 1)', column: (p, _x, st) => Math.log2(chainNamedListings(p, st) + 1) },
];
const VALUE_COLUMN = new Map(VALUE_COLUMNS.map((t) => [t.term, t]));

/** Every candidate the gate tries, the category offset last. */
export const VALUE_TERMS: { term: string; label: string }[] = [
  ...VALUE_COLUMNS.map((t) => ({ term: t.term, label: t.label })),
  { term: 'category', label: 'category offset (shrunk median residual)' },
];

/** What a value curve is made of: its fitted columns, and whether the category offset rides on top. */
interface ValueSpec {
  terms: string[];
  category: boolean;
}

/** A fitted value curve: its coefficients and its log10 prediction, at the protocol's own TVL or at another. */
interface ValueModel {
  beta: number[];
  predict: (p: SnapshotProtocol, atLogTvl?: number) => number;
}

/** The value model's design row: intercept, log TVL, then one column per fitted term. */
function valueDesign(p: SnapshotProtocol, x: number, terms: string[], st: Structure): number[] {
  const row: number[] = [1, x];
  for (const term of terms) row.push(VALUE_COLUMN.get(term)!.column(p, x, st));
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

/** Fit one value curve on a list of tokenized peers; null when there is nothing to fit on. */
function fitValue(train: SnapshotProtocol[], spec: ValueSpec, st: Structure): ValueModel | null {
  if (train.length === 0) return null;
  const design = train.map((p) => valueDesign(p, logTvl(p), spec.terms, st));
  const y = train.map((p) => Math.log10(p.mcap_usd!));
  const beta = huberFit(design, y);
  if (beta === null) return null;
  const offsets = spec.category
    ? categoryAdjustments(train, train.map((_, i) => y[i]! - dot(design[i]!, beta)))
    : new Map<string, number>();
  return {
    beta,
    predict: (p, atLogTvl) => dot(valueDesign(p, atLogTvl ?? logTvl(p), spec.terms, st), beta) + (offsets.get(p.category ?? 'None') ?? 0),
  };
}

/** The median |log10 error| of a spec fitted on `train` and tested on `test`: never in-sample. */
function heldOutError(spec: ValueSpec, train: SnapshotProtocol[], test: SnapshotProtocol[], st: Structure): number {
  const model = fitValue(train, spec, st);
  if (model === null || test.length === 0) return Infinity;
  return median(test.map((p) => Math.abs(Math.log10(p.mcap_usd!) - model.predict(p))));
}

/** The same, on a pair of halves, each fitting the other: the mean of the two directions. */
function crossError(spec: ValueSpec, a: SnapshotProtocol[], b: SnapshotProtocol[], st: Structure): number {
  return (heldOutError(spec, a, b, st) + heldOutError(spec, b, a, st)) / 2;
}

// ---------------------------------------------------------------- peer odds

/** A group's token rate as shrunk log-odds against the base rate: (tokens + k*base) / (n + k). */
function shrunkRate(tally: Tally, key: string, base: number, k: number): number {
  const e = tally.get(key);
  if (e === undefined) return 0;
  return logit((e.tokens + k * base) / (e.n + k)) - logit(base);
}

/** What a feature group may read: the structure, and the encoders learned on the fitting fold. */
interface OddsContext {
  st: Structure;
  base: number;
  categoryTally: Tally;
  chainTally: Tally;
}

/** A group of the odds model's columns. `sib` is the protocol's siblings in the tally it is scored against. */
interface OddsGroup {
  key: string;
  label: string;
  columns: (p: SnapshotProtocol, ctx: OddsContext, sib: { n: number; tokens: number }) => number[];
}

function chainRates(p: SnapshotProtocol, ctx: OddsContext): number[] {
  return p.chains.map((c) => shrunkRate(ctx.chainTally, c, ctx.base, CHAIN_RATE_SHRINK));
}

/** Every feature group the odds model knows; a fit names the ones it uses. */
const ODDS_GROUPS: OddsGroup[] = [
  { key: 'tvl', label: 'log10 TVL', columns: (p) => [logTvl(p) - TVL_PIVOT] },
  { key: 'tvl_per_chain', label: 'log10 TVL per chain', columns: (p) => [logTvl(p) - Math.log10(Math.max(1, p.chains.length)) - 7.2] },
  { key: 'age_share', label: 'age (share of 1,500 days)', columns: (p, ctx) => [ageShare(p, ctx.st.asOf)] },
  {
    key: 'age_buckets',
    label: 'four age buckets',
    columns: (p, ctx) => {
      const age = ageDays(ctx.st.asOf, p.listed_at);
      return [
        age !== null && age < 180 ? 1 : 0,
        age !== null && age >= 180 && age < 365 ? 1 : 0,
        age !== null && age >= 365 && age < 730 ? 1 : 0,
        age !== null && age >= 1095 ? 1 : 0,
      ];
    },
  },
  {
    key: 'growth',
    label: '7-day growth, winsorized at ±30% (signed and absolute)',
    columns: (p) => {
      const g = clamp(finite(p.change_7d, 0), -30, 30) / 30;
      return [g, Math.abs(g)];
    },
  },
  { key: 'chains', label: 'chain count (log, plus a single-chain flag)', columns: (p) => [Math.log10(p.chains.length + 1) - 0.4, p.chains.length === 1 ? 1 : 0] },
  {
    // aperture-2's chain encoder, kept only so the previous feature set can be refitted for comparison
    key: 'chain_first_mean',
    label: 'chain token rate (first chain and mean, shrunk)',
    columns: (p, ctx) => {
      const r = chainRates(p, ctx);
      return [r.length > 0 ? r[0]! : 0, mean(r)];
    },
  },
  { key: 'versioned', label: 'versioned name', columns: (p) => [VERSIONED.test(p.name) ? 1 : 0] },
  {
    key: 'name_shape',
    label: 'name shape (word count, wrapped/staked word, generic suffix)',
    columns: (p) => {
      const words = p.name.trim().split(/\s+/).length;
      return [words >= 3 ? 1 : 0, words === 1 ? 1 : 0, WRAPPED_WORD.test(p.name) ? 1 : 0, GENERIC_SUFFIX.test(p.name) ? 1 : 0];
    },
  },
  {
    key: 'family_size',
    label: 'brand family size',
    columns: (p, ctx) => {
      const n = familySize(p, ctx.st);
      return [Math.log2(n + 1), n > 0 ? 1 : 0];
    },
  },
  {
    key: 'siblings',
    label: 'sibling products recording a token (never the protocol itself)',
    columns: (_p, _ctx, sib) => [sib.n > 0 ? (sib.tokens + 0.5) / (sib.n + 1) - 0.5 : 0, sib.tokens > 0 ? 1 : 0, sib.n > 0 && sib.tokens === 0 ? 1 : 0],
  },
  {
    key: 'category_x_tvl',
    label: 'category token rate × log10 TVL',
    columns: (p, ctx) => [shrunkRate(ctx.categoryTally, p.category ?? 'None', ctx.base, CATEGORY_RATE_SHRINK) * (logTvl(p) - TVL_PIVOT)],
  },
  {
    key: 'tvl_x_age',
    label: 'log10 TVL × log age',
    columns: (p, ctx) => [(logTvl(p) - TVL_PIVOT) * (Math.log10((ageDays(ctx.st.asOf, p.listed_at) ?? AGE_CAP_DAYS) + 30) - 2.8)],
  },
  {
    key: 'weakest_chain',
    label: 'token rate of the protocol’s weakest chain (shrunk)',
    columns: (p, ctx) => {
      const r = chainRates(p, ctx);
      return [r.length > 0 ? Math.min(...r) : 0];
    },
  },
  { key: 'chain_named', label: 'named after a chain (log of that chain’s listings)', columns: (p, ctx) => [Math.log2(chainNamedListings(p, ctx.st) + 1)] },
  { key: 'home_chain', label: `alone on a chain at most ${HOME_CHAIN_MAX} protocols touch`, columns: (p, ctx) => [onHomeChain(p, ctx.st) ? 1 : 0] },
];
const ODDS_GROUP = new Map(ODDS_GROUPS.map((g) => [g.key, g]));

/** aperture-2's feature set, refitted on the same checks so the page can show the change, not claim it. */
export const ODDS_PREVIOUS_SET = [
  'tvl', 'tvl_per_chain', 'age_share', 'age_buckets', 'growth', 'chains', 'chain_first_mean',
  'versioned', 'name_shape', 'family_size', 'siblings', 'category_x_tvl', 'tvl_x_age',
];

/**
 * The feature set the board uses. Against aperture-2 it swaps the two chain-rate columns for the
 * weakest chain's rate alone and adds the two chain-identity groups; each change raised the strict
 * held-out AUC on both time folds and on random halves, and nothing was picked from an in-sample fit.
 */
export const ODDS_SET = [
  'tvl', 'tvl_per_chain', 'age_share', 'age_buckets', 'growth', 'chains',
  'versioned', 'name_shape', 'family_size', 'siblings', 'category_x_tvl', 'tvl_x_age',
  'weakest_chain', 'chain_named', 'home_chain',
];

/** The odds model's feature groups, as the method page prints them. */
export const ODDS_FEATURES = ODDS_SET.map((key) => ODDS_GROUP.get(key)!.label);

/** A fitted odds model: its score (log-odds) for a protocol, given the tally its siblings are read from. */
interface OddsModel {
  score: (p: SnapshotProtocol, siblingTally: Tally, holdsSelf: boolean) => number;
  trainTally: Tally;
}

/**
 * Fit the peer-odds model on a list of protocols with a named feature set. Every encoder that
 * reads a label (category and chain token rates, the sibling tally) and the standardization are
 * learned from that list alone, so a held-out fold never lends a label to the fit.
 */
function fitOdds(train: SnapshotProtocol[], set: string[], st: Structure): OddsModel {
  const ctx: OddsContext = {
    st,
    base: clamp(mean(train.map(hasToken)), 0.01, 0.99),
    categoryTally: new Map(),
    chainTally: new Map(),
  };
  for (const p of train) {
    tallyAdd(ctx.categoryTally, p.category ?? 'None', hasToken(p));
    for (const c of p.chains) tallyAdd(ctx.chainTally, c, hasToken(p));
  }
  const trainTally = familyTally(train);
  const groups = set.map((key) => ODDS_GROUP.get(key)!);
  const raw = (p: SnapshotProtocol, siblingTally: Tally, holdsSelf: boolean): number[] => {
    const sib = siblingsOf(p, siblingTally, holdsSelf);
    const row: number[] = [];
    for (const g of groups) for (const v of g.columns(p, ctx, sib)) row.push(v);
    return row;
  };
  if (train.length === 0) return { score: () => 0, trainTally };
  const rawTrain = train.map((p) => raw(p, trainTally, true));
  const width = rawTrain[0]!.length;
  const center: number[] = [];
  const spread: number[] = [];
  for (let i = 0; i < width; i++) {
    const m = rawTrain.reduce((s, r) => s + r[i]!, 0) / rawTrain.length;
    const v = rawTrain.reduce((s, r) => s + (r[i]! - m) * (r[i]! - m), 0) / rawTrain.length;
    center.push(m);
    spread.push(Math.sqrt(v) || 1);
  }
  const scaled = (r: number[]): number[] => [1, ...r.map((v, i) => (v - center[i]!) / spread[i]!)];
  const w = ridgeLogistic(rawTrain.map(scaled), train.map(hasToken), ODDS_RIDGE);
  return { score: (p, siblingTally, holdsSelf) => dot(scaled(raw(p, siblingTally, holdsSelf)), w), trainTally };
}

/** Held-out AUC of a set fitted on `train` and scored on `test`: strict, then leave-one-out siblings. */
function oddsAuc(train: SnapshotProtocol[], test: SnapshotProtocol[], set: string[], st: Structure): { strict: number; loo: number } {
  const model = fitOdds(train, set, st);
  const labels = test.map(hasToken);
  return {
    strict: auc(test.map((p) => model.score(p, model.trainTally, false)), labels),
    loo: auc(test.map((p) => model.score(p, st.brand, true)), labels),
  };
}

/** Strict AUC on a pair of halves, each fitting the other: the mean of the two directions. */
function crossAuc(a: SnapshotProtocol[], b: SnapshotProtocol[], set: string[], st: Structure): number {
  return (oddsAuc(a, b, set, st).strict + oddsAuc(b, a, set, st).strict) / 2;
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
  const st = readStructure(snapshot);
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
  const datedPeers = peers.filter((p) => p.listed_at !== null).sort(byListing);
  const half = Math.floor(datedPeers.length / 2);
  const foldOld = datedPeers.slice(0, half);
  const foldNew = datedPeers.slice(half);
  const [peerHalfA, peerHalfB] = randomHalves(peers, GATE_SEED);

  /** A spec's three held-out checks: older fits newer, newer fits older, and the seeded random halves. */
  const checks = (spec: ValueSpec): { o2n: number; n2o: number; rnd: number } => ({
    o2n: heldOutError(spec, foldOld, foldNew, st),
    n2o: heldOutError(spec, foldNew, foldOld, st),
    rnd: crossError(spec, peerHalfA, peerHalfB, st),
  });
  const baseSpec: ValueSpec = { terms: [], category: false };
  const baseErr = checks(baseSpec);

  // --- the gate, forward stepwise: each round tests every remaining term against the curve as
  // it stands, on all three checks; the best passer joins, and the rest are tested again.
  const withTerm = (spec: ValueSpec, term: string): ValueSpec =>
    term === 'category' ? { terms: spec.terms, category: true } : { terms: [...spec.terms, term], category: spec.category };
  const termGates: TermGate[] = [];
  const keptTerms: string[] = [];
  let finalSpec = baseSpec;
  let standing = baseErr;
  for (let round = 1; round <= VALUE_TERMS.length; round++) {
    const against = keptTerms.length === 0 ? 'base curve' : `base + ${keptTerms.join(' + ')}`;
    const tried = VALUE_TERMS.filter((t) => !keptTerms.includes(t.term)).map((t) => {
      const e = checks(withTerm(finalSpec, t.term));
      return { term: t.term, e, passed: e.o2n < standing.o2n && e.n2o < standing.n2o && e.rnd < standing.rnd };
    });
    const passers = tried.filter((t) => t.passed).sort((a, b) => a.e.o2n + a.e.n2o - (b.e.o2n + b.e.n2o));
    const winner = passers.length > 0 ? passers[0]! : null;
    for (const t of tried) {
      termGates.push({
        term: t.term,
        round,
        against,
        fold_old_to_new: t.e.o2n,
        fold_new_to_old: t.e.n2o,
        fold_random: t.e.rnd,
        passed: t.passed,
        kept: winner !== null && winner.term === t.term,
      });
    }
    if (winner === null) break;
    keptTerms.push(winner.term);
    finalSpec = withTerm(finalSpec, winner.term);
    standing = winner.e;
  }

  // --- the stress test: the kept curve against the base curve on many more seeded random halves.
  // It is reported, not used to pick anything: a term that only wins on the time folds shows here.
  let stressBase = 0;
  let stressModel = 0;
  let stressWins = 0;
  for (let k = 1; k <= STRESS_SPLITS; k++) {
    const [a, b] = randomHalves(peers, GATE_SEED + 7919 * k);
    const eb = crossError(baseSpec, a, b, st);
    const em = crossError(finalSpec, a, b, st);
    stressBase += eb / STRESS_SPLITS;
    stressModel += em / STRESS_SPLITS;
    if (em < eb) stressWins += 1;
  }

  // --- final curve on all peers, with the kept terms only
  const fittedTerms = finalSpec.terms;
  const finalModel = fitValue(peers, finalSpec, st);
  if (finalModel === null) throw new SnapshotError('the snapshot carries no tokenized peer with a market cap to fit the size curve on');
  const betaFinal = finalModel.beta;
  const finalResiduals = peers.map((p) => Math.log10(p.mcap_usd!) - finalModel.predict(p));
  const curveValue = (p: SnapshotProtocol): number => Math.pow(10, finalModel.predict(p));

  // --- peer launch odds: ridge logistic over all protocols, held out three ways
  const datedAll = snapshot.protocols.filter((p) => p.listed_at !== null).sort(byListing);
  const halfAll = Math.floor(datedAll.length / 2);
  const allOld = datedAll.slice(0, halfAll);
  const allNew = datedAll.slice(halfAll);
  const [allHalfA, allHalfB] = randomHalves(snapshot.protocols, GATE_SEED);
  /** The strict AUC of one feature set on the three checks: time folds and the seeded random halves. */
  const aucChecks = (set: string[]): AucChecks => ({
    old_to_new: oddsAuc(allOld, allNew, set, st).strict,
    new_to_old: oddsAuc(allNew, allOld, set, st).strict,
    random: crossAuc(allHalfA, allHalfB, set, st),
  });
  const aucO2N = oddsAuc(allOld, allNew, ODDS_SET, st);
  const aucN2O = oddsAuc(allNew, allOld, ODDS_SET, st);
  const aucRA = oddsAuc(allHalfA, allHalfB, ODDS_SET, st);
  const aucRB = oddsAuc(allHalfB, allHalfA, ODDS_SET, st);
  const aucPrevO2N = oddsAuc(allOld, allNew, ODDS_PREVIOUS_SET, st);
  const aucPrevN2O = oddsAuc(allNew, allOld, ODDS_PREVIOUS_SET, st);
  const oddsPrevious: AucChecks = {
    old_to_new: aucPrevO2N.strict,
    new_to_old: aucPrevN2O.strict,
    random: (oddsAuc(allHalfA, allHalfB, ODDS_PREVIOUS_SET, st).strict + oddsAuc(allHalfB, allHalfA, ODDS_PREVIOUS_SET, st).strict) / 2,
  };
  // Ablation: what each feature group is worth, held out on the same three checks.
  const oddsAblation: ({ group: string } & AucChecks)[] = ODDS_SET.map((group) => ({
    group,
    ...aucChecks(ODDS_SET.filter((k) => k !== group)),
  }));
  // Confirmation: folds that took no part in choosing the features — the dated protocols cut
  // into an inner quarter and the outer remainder, the even/odd listing order, and twelve
  // further seeded random halves. Previous set against this one, strict AUC.
  const quarter = Math.floor(datedAll.length / 4);
  const inner = datedAll.slice(quarter, 3 * quarter);
  const outer = [...datedAll.slice(0, quarter), ...datedAll.slice(3 * quarter)];
  const even = datedAll.filter((_, i) => i % 2 === 0);
  const odd = datedAll.filter((_, i) => i % 2 === 1);
  const confirmRandom = (set: string[]): number => {
    let sum = 0;
    for (let i = 0; i < CONFIRM_SPLITS; i++) {
      const [a, b] = randomHalves(snapshot.protocols, GATE_SEED + 104729 * (11 + i));
      sum += crossAuc(a, b, set, st);
    }
    return sum / CONFIRM_SPLITS;
  };
  const oddsConfirm: { check: string; previous: number; model: number }[] = [
    {
      check: 'inner quarter fits, outer tests',
      previous: oddsAuc(inner, outer, ODDS_PREVIOUS_SET, st).strict,
      model: oddsAuc(inner, outer, ODDS_SET, st).strict,
    },
    {
      check: 'outer fits, inner quarter tests',
      previous: oddsAuc(outer, inner, ODDS_PREVIOUS_SET, st).strict,
      model: oddsAuc(outer, inner, ODDS_SET, st).strict,
    },
    {
      check: 'even/odd listing order (mean of both directions)',
      previous: (oddsAuc(even, odd, ODDS_PREVIOUS_SET, st).strict + oddsAuc(odd, even, ODDS_PREVIOUS_SET, st).strict) / 2,
      model: (oddsAuc(even, odd, ODDS_SET, st).strict + oddsAuc(odd, even, ODDS_SET, st).strict) / 2,
    },
    {
      check: '12 random halves (mean of both directions)',
      previous: confirmRandom(ODDS_PREVIOUS_SET),
      model: confirmRandom(ODDS_SET),
    },
  ];

  // The board's odds are cross-fitted: a protocol is scored by a fit that never trained on it,
  // and its sibling feature reads every other protocol's record but never its own.
  const ordered = [...snapshot.protocols].sort(bySlug);
  const crossOdds = new Map<string, number>();
  for (let f = 0; f < ODDS_CROSSFIT_FOLDS; f++) {
    const model = fitOdds(ordered.filter((_, i) => i % ODDS_CROSSFIT_FOLDS !== f), ODDS_SET, st);
    ordered.forEach((p, i) => {
      if (i % ODDS_CROSSFIT_FOLDS === f) crossOdds.set(p.slug, sigmoid(model.score(p, st.brand, true)));
    });
  }
  const aucCrossfit = auc(ordered.map((p) => crossOdds.get(p.slug)!), ordered.map(hasToken));
  const launchOdds = (p: SnapshotProtocol): number => crossOdds.get(p.slug) ?? 0.5;
  // Calibration: the cross-fitted board odds in five equal bins — mean predicted odds against
  // the observed token share, so the page can show whether the odds mean what they say.
  const byOdds = [...ordered].sort((a, b) => crossOdds.get(a.slug)! - crossOdds.get(b.slug)! || bySlug(a, b));
  const oddsCalibration: { n: number; predicted: number; observed: number }[] = [];
  for (let bin = 0; bin < 5; bin++) {
    const lo = Math.floor((byOdds.length * bin) / 5);
    const hi = Math.floor((byOdds.length * (bin + 1)) / 5);
    const slice = byOdds.slice(lo, hi);
    oddsCalibration.push({
      n: slice.length,
      predicted: Math.round(mean(slice.map((p) => crossOdds.get(p.slug)!)) * 1000) / 1000,
      observed: Math.round(mean(slice.map(hasToken)) * 1000) / 1000,
    });
  }

  // The grid every row's own curve is drawn on: the peers' and the board's TVL range.
  const logTvls = [...peers, ...chosen.values()].map((p) => Math.log10(Math.max(p.tvl_usd, 1)));
  const gridLo = Math.min(...logTvls) - 0.2;
  const gridHi = Math.max(...logTvls) + 0.2;
  const curveGrid = [0, 1, 2, 3, 4].map((i) => Math.round((gridLo + ((gridHi - gridLo) * i) / 4) * 1000) / 1000);
  const curvePts = (p: SnapshotProtocol): number[] =>
    curveGrid.map((x) => Math.round(finalModel.predict({ ...p, tvl_usd: Math.pow(10, x) }) * 1000) / 1000);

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
    const modelB = fitValue(sample, finalSpec, st);
    if (modelB === null) continue;
    const curveB = (p: SnapshotProtocol): number => Math.pow(10, modelB.predict(p));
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

  const r4 = (v: number): number => Math.round(v * 10000) / 10000;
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
      siblings: siblingsOf(s.p, st.brand, true).n,
      sibling_tokens: siblingsOf(s.p, st.brand, true).tokens,
      family_share: r4(familyShare(s.p, st)),
      chain_named: chainNamedListings(s.p, st) > 0,
      home_chain: onHomeChain(s.p, st),
      curve_pts: curvePts(s.p),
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
  const r3 = (v: number): number => Math.round(v * 1000) / 1000;
  const labelOf = (term: string): string => VALUE_TERMS.find((t) => t.term === term)?.label ?? term;
  const curveCoefs = fittedTerms.map((term, i) => ({ term, label: labelOf(term), coef: r3(betaFinal[i + 2]!) }));
  const signed = (v: number): string => (v < 0 ? ` − ${Math.abs(v)}` : ` + ${v}`);
  const curveFormula =
    `log10(market cap) = ${r3(betaFinal[0]!)}${signed(r3(betaFinal[1]!))} × log10(TVL)` +
    curveCoefs.map((c) => `${signed(c.coef)} × ${c.label}`).join('') +
    (finalSpec.category ? ' + category offset' : '');
  const validation: Validation = {
    curve_intercept: r3(betaFinal[0]!),
    curve_slope: r3(betaFinal[1]!),
    curve_coefs: curveCoefs,
    curve_formula: curveFormula,
    curve_peers: peers.length,
    curve_median_abs_resid_dex: r3(median(finalResiduals.map((r) => Math.abs(r)))),
    base_fold_old_to_new: r3(baseErr.o2n),
    base_fold_new_to_old: r3(baseErr.n2o),
    base_fold_random: r3(baseErr.rnd),
    model_fold_old_to_new: r3(standing.o2n),
    model_fold_new_to_old: r3(standing.n2o),
    model_fold_random: r3(standing.rnd),
    stress: { splits: STRESS_SPLITS, base_mean: r3(stressBase), model_mean: r3(stressModel), model_wins: stressWins },
    terms: termGates.map((t) => ({
      term: t.term,
      round: t.round,
      against: t.against,
      fold_old_to_new: r3(t.fold_old_to_new),
      fold_new_to_old: r3(t.fold_new_to_old),
      fold_random: r3(t.fold_random),
      passed: t.passed,
      kept: t.kept,
    })),
    kept_terms: keptTerms,
    odds_auc_old_to_new: r3(aucO2N.strict),
    odds_auc_new_to_old: r3(aucN2O.strict),
    odds_auc_random: r3((aucRA.strict + aucRB.strict) / 2),
    odds_auc_loo_old_to_new: r3(aucO2N.loo),
    odds_auc_loo_new_to_old: r3(aucN2O.loo),
    odds_auc_loo_random: r3((aucRA.loo + aucRB.loo) / 2),
    odds_auc_crossfit: r3(aucCrossfit),
    odds_features: [...ODDS_FEATURES],
    odds_previous: { old_to_new: r3(oddsPrevious.old_to_new), new_to_old: r3(oddsPrevious.new_to_old), random: r3(oddsPrevious.random) },
    odds_ablation: oddsAblation.map((a) => ({ group: a.group, old_to_new: r3(a.old_to_new), new_to_old: r3(a.new_to_old), random: r3(a.random) })),
    odds_confirm: oddsConfirm.map((c) => ({ check: c.check, previous: r3(c.previous), model: r3(c.model) })),
    odds_calibration: oddsCalibration,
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
      siblings: r.siblings,
      sibling_tokens: r.sibling_tokens,
      family_share: r.family_share,
      chain_named: r.chain_named,
      home_chain: r.home_chain,
      curve_pts: r.curve_pts,
      farm_steps: r.farm_steps,
    })),
    live,
    quarantine,
    peers: peers.map((p) => ({ tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd! })),
    curve_grid: curveGrid,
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


