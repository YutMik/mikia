import { describe, expect, it } from "vitest";
import tutorial from "../../data/instances/tutorial.json";
import type { Instance } from "../model/types";
import { baseContext, evaluate } from "../model/evaluate";
import { expandFromTrucks } from "../model/greedyRaw";
import { createSAState, stepSA, type SAParams } from "./saCore";

const instance = tutorial as unknown as Instance;

describe("Simulated Annealing core", () => {
  it("探索で初期解（トラック0＝全欠品）から利益が改善する", () => {
    const ctx = baseContext(instance);
    const params: SAParams = { T0: 8000, gamma: 0.98, maxIter: 8000, coolEvery: 50, seed: 42 };
    const state = createSAState(instance, ctx, params);
    const initialProfit = state.bestProfit;
    stepSA(instance, ctx, state, params, 8000);
    expect(state.bestProfit).toBeGreaterThan(initialProfit);
    expect(state.bestProfit).toBeGreaterThan(0);
    // ベスト解は展開しても違反なし
    const b = evaluate(instance, expandFromTrucks(instance, state.best, ctx), ctx);
    expect(b.violations).toHaveLength(0);
    expect(b.profit).toBe(state.bestProfit);
  });

  it("低温では現在解が安定し、受理率が下がる", () => {
    const ctx = baseContext(instance);
    const params: SAParams = { T0: 1, gamma: 1, maxIter: 4000, coolEvery: 1e9, seed: 7 };
    const state = createSAState(instance, ctx, params);
    stepSA(instance, ctx, state, params, 2000);
    const coldRate = state.accepted / state.tried;

    const hotParams: SAParams = { T0: 100000, gamma: 1, maxIter: 4000, coolEvery: 1e9, seed: 7 };
    const hotState = createSAState(instance, ctx, hotParams);
    stepSA(instance, ctx, hotState, hotParams, 2000);
    const hotRate = hotState.accepted / hotState.tried;

    expect(hotRate).toBeGreaterThan(coldRate);
  });
});
