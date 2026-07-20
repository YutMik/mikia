import { describe, expect, it } from "vitest";
import tutorial from "../../data/instances/tutorial.json";
import type { Instance } from "./types";
import { baseContext, evaluate } from "./evaluate";
import { expandFromTrucks } from "./greedyRaw";

const instance = tutorial as unknown as Instance;

describe("expandFromTrucks (greedyRaw)", () => {
  it("十分なトラックがあれば違反ゼロ・欠品ゼロの解に展開される", () => {
    const ctx = baseContext(instance);
    // f1→r1: 需要35→4台, f1→r2: 20→2台, f2→r3: 25→3台, f2→r4: 15→2台
    const z = {
      f1: { r1: 4, r2: 2, r3: 0, r4: 0 },
      f2: { r1: 0, r2: 0, r3: 3, r4: 2 },
    };
    const sol = expandFromTrucks(instance, z, ctx);
    const b = evaluate(instance, sol, ctx);
    expect(b.violations).toHaveLength(0);
    expect(Object.values(b.shortage).reduce((a, v) => a + v, 0)).toBe(0);
    expect(b.profit).toBeGreaterThan(0);
  });

  it("トラックゼロなら何も運ばず全欠品になる", () => {
    const ctx = baseContext(instance);
    const z = { f1: { r1: 0, r2: 0, r3: 0, r4: 0 }, f2: { r1: 0, r2: 0, r3: 0, r4: 0 } };
    const sol = expandFromTrucks(instance, z, ctx);
    const b = evaluate(instance, sol, ctx);
    expect(b.revenue).toBe(0);
    expect(b.violations).toHaveLength(0);
  });

  it("生産能力を超える需要には在庫の範囲でしか出荷しない（違反を作らない）", () => {
    const ctx = baseContext(instance);
    ctx.demand.r1 = 200; // 総需要260 > 総能力105
    const z = { f1: { r1: 20, r2: 2, r3: 0, r4: 0 }, f2: { r1: 0, r2: 0, r3: 3, r4: 2 } };
    const sol = expandFromTrucks(instance, z, ctx);
    const b = evaluate(instance, sol, ctx);
    expect(b.violations).toHaveLength(0);
  });
});
