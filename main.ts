// BTC Ledger bot v1: low-turnover trend follower with a drawdown guard.
//
// Why this shape: the practice window (2026-12-01..04) shows all three assets
// rising vs BTC (ETH +9.5%, SOL +7.1%, RAY +9.9%) with small drawdowns, while the
// baseline momentum bot still finished at 0.788 BTC because 440 trades x 0.3% fee
// ate 0.232 BTC. Fees, not direction, are the main enemy. So this bot trades
// rarely: it buys an asset only on a confirmed uptrend, holds through noise, and
// exits on a trend break or when the simulated equity drawdown gets too big.
// Score = final BTC x (1 - worst drawdown), so protecting the downside is worth
// as much as catching the upside.
//
// Rules, all in exact BigInt math (prices are pBTC strings):
//   - Per asset: keep the last 32 closes. Fast MA(4) vs slow MA(10).
//   - Buy 30% only on a BREAKOUT: close > slow MA by >1% and fast MA above slow
//     MA (three assets x 30% ~= 90% invested). In a choppy market the price
//     oscillates around its MAs; a plain
//     crossover fires dozens of times and fees eat the account. The 1% margin
//     keeps the bot flat through chop and lets it in only on a real move.
//   - Sell 100% only on a confirmed breakdown: this close and the previous one
//     both >1% below the slow MA.
//   - Drawdown guard: a simulated ledger tracks BTC balance, positions and
//     pending fills exactly like the replay (fills at the next candle's open,
//     0.3% fee). If equity drawdown from its peak exceeds 6%, sell everything.
//   - No new buys after step 270 of 288: a late buy cannot exit before the
//     final liquidation, so it risks a drop with no way out.
//   - Orders settle at the next step's open; an order on an asset whose next
//     line is later than t + 15min was rejected, so nothing changes.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON line in per candle, exactly one
// JSON line out, read until stdin ends, then exit. A line it cannot read is
// answered hold. No imports, erasable TypeScript (node 22 runs it as it is).

const STEP_MS = 15 * 60_000;
const HOLD = { action: 'hold' } as const;
const BUY_PCT = 30;
const SELL_PCT = 100;
const FAST_N = 4;
const SLOW_N = 10;
const WARMUP = 4;
const MAX_DD_BPS = 600; // 6% equity drawdown -> exit everything
const NO_BUY_AFTER_STEP = 270; // window is 288 steps; a buy after step 270 cannot exit in time
const FEE_NUM = 9970n; // 0.3% fee: keep 9970/10000
const SCALE = 1_000_000_000_000n; // 10^12

interface AssetView {
  closes: bigint[]; // last closes, oldest first, max 32
  qty: bigint; // position in 10^-12 units (0 = flat)
  pending: { side: 'buy' | 'sell'; spend: bigint; t: number } | null;
}

const views = new Map<string, AssetView>();
let btc = SCALE; // BTC balance in pBTC, starts at 1 BTC
let lastStepT = -1; // last distinct step timestamp seen
let stepCount = 0; // distinct 15-minute steps seen
let peak = SCALE; // peak total holdings in pBTC
let reserved = 0n; // pBTC committed to buys not yet filled

function view(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], qty: 0n, pending: null }));
  return v;
}

/** Total holdings E = BTC balance + positions at latest close. (Pending buy money
 *  still sits in the BTC balance until it fills, so it must NOT be added again:
 *  counting it twice fakes a +34% equity jump on every buy and a phantom
 *  drawdown when the fill lands.) */
function equity(): bigint {
  let e = btc;
  for (const v of views.values()) {
    if (v.qty > 0n && v.closes.length > 0) e += (v.qty * v.closes[v.closes.length - 1]) / SCALE;
  }
  return e;
}

/** Settle the pending order for this asset at this line's open (only when this is the very next step). */
function settle(v: AssetView, t: number, open: bigint): void {
  if (v.pending === null) return;
  const p = v.pending;
  v.pending = null;
  if (t !== p.t + STEP_MS) return; // rejected: no candle at the next step
  if (p.side === 'buy') {
    reserved -= p.spend;
    const qty = ((p.spend * FEE_NUM) / 10000n) * SCALE / open;
    if (qty > 0n) {
      btc -= p.spend;
      v.qty += qty;
    }
    // qty floored to 0: rejected at the fill, BTC untouched
  } else {
    const proceeds = ((v.qty * open) / SCALE) * FEE_NUM / 10000n;
    btc += proceeds;
    v.qty = 0n;
  }
}

function ma(closes: bigint[], n: number): bigint {
  const xs = closes.slice(-n);
  let s = 0n;
  for (const x of xs) s += x;
  return s / BigInt(xs.length);
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const v = view(asset as string);
  const o = BigInt(open);
  const k = BigInt(close);
  const tt = t as number;

  if (tt !== lastStepT) { lastStepT = tt; stepCount++; }
  settle(v, tt, o);

  v.closes.push(k);
  if (v.closes.length > 32) v.closes.shift();

  const e = equity();
  if (e > peak) peak = e;
  const ddBps = ((peak - e) * 10000n) / peak;

  // Drawdown guard: exit everything, now. Disarm so it cannot buy straight back in.
  if (ddBps > BigInt(MAX_DD_BPS) && v.qty > 0n) {
    v.pending = { side: 'sell', spend: 0n, t: tt };
    return { action: 'sell', pct: SELL_PCT };
  }

  if (v.closes.length < WARMUP) return HOLD;

  const fast = ma(v.closes, FAST_N);
  const slow = ma(v.closes, SLOW_N);

  if (v.qty > 0n) {
    // Holding: exit only on a CONFIRMED breakdown — this close and the previous
    // one both more than 1% below the slow MA.
    const prev = v.closes[v.closes.length - 2];
    const below = (x: bigint): boolean => x * 100n < slow * 99n;
    if (below(k) && prev !== undefined && below(prev)) {
      v.pending = { side: 'sell', spend: 0n, t: tt };
      return { action: 'sell', pct: SELL_PCT };
    }
    return HOLD;
  }

  // Flat: enter only on a breakout — close more than 1% above the slow MA with
  // the fast MA above the slow one. The margin is the whole filter: in chop the
  // price never clears it, so the bot stays flat and pays no fees.
  if (stepCount <= NO_BUY_AFTER_STEP && fast > slow && k * 100n > slow * 101n) {
    const spend = (e * BigInt(BUY_PCT)) / 100n;
    if (spend <= 0n || spend > btc - reserved) return HOLD;
    reserved += spend;
    v.pending = { side: 'buy', spend, t: tt };
    return { action: 'buy', pct: BUY_PCT };
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
