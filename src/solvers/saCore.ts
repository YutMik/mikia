import type { Instance, WeekContext } from "../model/types";
import { evaluate } from "../model/evaluate";
import { expandFromTrucks } from "../model/greedyRaw";
import { mulberry32 } from "../model/events";

/**
 * Simulated Annealing のコア（worker から分離してテスト可能に）。
 * 解表現は z[f][r] の整数ベクトル（8次元）。y・x は greedyRaw で復元して evaluate する。
 */

export type TruckVector = Record<string, Record<string, number>>;

export interface SAState {
  current: TruckVector;
  currentProfit: number;
  best: TruckVector;
  bestProfit: number;
  T: number;
  iter: number;
  accepted: number;
  tried: number;
}

export interface SAParams {
  T0: number;
  gamma: number;
  maxIter: number;
  /** 幾何冷却を適用する間隔（iter） */
  coolEvery: number;
  seed: number;
}

export function profitOf(instance: Instance, z: TruckVector, ctx: WeekContext): number {
  return evaluate(instance, expandFromTrucks(instance, z, ctx), ctx).profit;
}

export function cloneZ(z: TruckVector): TruckVector {
  const out: TruckVector = {};
  for (const f of Object.keys(z)) out[f] = { ...z[f] };
  return out;
}

export function initialZ(instance: Instance): TruckVector {
  // 初期解: 各アーク0台（そこから登っていく方がSAの軌跡が見えて楽しい）
  const z: TruckVector = {};
  for (const f of instance.factories) {
    z[f.id] = {};
    for (const r of instance.retailers) z[f.id][r.id] = 0;
  }
  return z;
}

export function createSAState(
  instance: Instance,
  ctx: WeekContext,
  params: SAParams,
  initial?: TruckVector,
): SAState {
  const z = initial ? cloneZ(initial) : initialZ(instance);
  const p = profitOf(instance, z, ctx);
  return {
    current: z,
    currentProfit: p,
    best: cloneZ(z),
    bestProfit: p,
    T: params.T0,
    iter: 0,
    accepted: 0,
    tried: 0,
  };
}

/** 近傍: ランダムに1アーク z±1、または2アーク間で1台移動 */
function neighbor(
  instance: Instance,
  z: TruckVector,
  rng: () => number,
  maxTrucks: number,
): TruckVector {
  const arcs: [string, string][] = [];
  for (const f of instance.factories) {
    for (const r of instance.retailers) arcs.push([f.id, r.id]);
  }
  const next = cloneZ(z);
  if (rng() < 0.6) {
    const [f, r] = arcs[Math.floor(rng() * arcs.length)];
    const delta = rng() < 0.5 ? 1 : -1;
    next[f][r] = Math.min(maxTrucks, Math.max(0, next[f][r] + delta));
  } else {
    const [f1, r1] = arcs[Math.floor(rng() * arcs.length)];
    const [f2, r2] = arcs[Math.floor(rng() * arcs.length)];
    if (next[f1][r1] > 0) {
      next[f1][r1] -= 1;
      next[f2][r2] = Math.min(maxTrucks, next[f2][r2] + 1);
    }
  }
  return next;
}

/**
 * SA を steps イテレーション進める（インプレース更新）。
 * T はライブオーバーライドされうるので state.T を毎回参照する。
 */
export function stepSA(
  instance: Instance,
  ctx: WeekContext,
  state: SAState,
  params: SAParams,
  steps: number,
): void {
  const rng = mulberry32(params.seed + state.iter);
  // 需要合計から妥当なトラック上限を決める（探索空間の暴走防止）
  const totalDemand = instance.retailers.reduce(
    (a, r) => a + (ctx.demand[r.id] ?? r.demand),
    0,
  );
  const maxTrucks = Math.ceil(totalDemand / instance.truckCap) + 2;

  for (let i = 0; i < steps; i++) {
    state.iter++;
    state.tried++;
    const cand = neighbor(instance, state.current, rng, maxTrucks);
    const candProfit = profitOf(instance, cand, ctx);
    const delta = candProfit - state.currentProfit; // 利益最大化: ΔCost = −Δ
    const accept = delta >= 0 || rng() < Math.exp(delta / Math.max(state.T, 1e-9));
    if (accept) {
      state.current = cand;
      state.currentProfit = candProfit;
      state.accepted++;
      if (candProfit > state.bestProfit) {
        state.best = cloneZ(cand);
        state.bestProfit = candProfit;
      }
    }
    if (state.iter % params.coolEvery === 0) {
      state.T = Math.max(1, state.T * params.gamma);
    }
  }
}
