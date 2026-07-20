import { describe, expect, it } from "vitest";
import tutorial from "../../data/instances/tutorial.json";
import type { Instance } from "./types";
import { baseContext, emptySolution, evaluate } from "./evaluate";

const instance = tutorial as unknown as Instance;

describe("evaluate", () => {
  it("空の解は全欠品ペナルティのみの赤字になる", () => {
    const ctx = baseContext(instance);
    const b = evaluate(instance, emptySolution(instance), ctx);
    const totalDemand = 35 + 20 + 25 + 15;
    expect(b.revenue).toBe(0);
    expect(b.shortageCost).toBe(totalDemand * 1200);
    expect(b.profit).toBe(-totalDemand * 1200);
    expect(b.violations).toHaveLength(0);
  });

  it("単純な1アーク解のコスト内訳が手計算と一致する", () => {
    const ctx = baseContext(instance);
    const sol = emptySolution(instance);
    sol.x.s1.f1 = 20; // → prod 10u (α=2)
    sol.z.f1.r1 = 1;
    sol.y.f1.r1 = 10;
    const b = evaluate(instance, sol, ctx);
    expect(b.harvestCost).toBe(300 * 20);
    expect(b.rawTransportCost).toBe(60 * 20);
    expect(b.productionCost).toBe(800 * 10);
    expect(b.truckCost).toBe(600);
    expect(b.holdingCost).toBe(0);
    expect(b.revenue).toBe(3500 * 10);
    expect(b.shortageCost).toBe((25 + 20 + 25 + 15) * 1200);
    expect(b.violations).toHaveLength(0);
    expect(b.profit).toBe(
      b.revenue - b.harvestCost - b.rawTransportCost - b.productionCost - b.truckCost - b.shortageCost,
    );
  });

  it("積載超過・供給超過が違反として検出されペナルティ換算される", () => {
    const ctx = baseContext(instance);
    const sol = emptySolution(instance);
    sol.x.s1.f1 = 150; // 供給上限120を30超過
    sol.z.f1.r1 = 1;
    sol.y.f1.r1 = 15; // 積載10を5超過
    const b = evaluate(instance, sol, ctx);
    const kinds = b.violations.map((v) => v.kind).sort();
    expect(kinds).toContain("supply");
    expect(kinds).toContain("truckLoad");
    expect(kinds).toContain("capacity"); // 150m³ → prod 75u が能力60を15超過
    expect(b.violationCost).toBe(Math.round((30 + 5 + 15) * 2000));
  });

  it("容量超過の在庫は廃棄され、廃棄コストが発生する", () => {
    const ctx = baseContext(instance);
    const sol = emptySolution(instance);
    sol.x.s1.f1 = 100; // prod 50u、出荷0 → inv 50 > cap 40
    const b = evaluate(instance, sol, ctx);
    expect(b.disposed.f1).toBe(10);
    expect(b.disposalCost).toBe(10 * 800);
    expect(b.endInventory.f1).toBe(40);
    expect(b.holdingCost).toBe(40 * 50);
  });

  it("イベント適用後のWeekContext（需要増・容量減）を反映する", () => {
    const ctx = baseContext(instance);
    ctx.demand.r4 = 38; // demand_spike ×2.5相当
    ctx.invCap.f1 = 20; // storage_overflow −50%相当
    const sol = emptySolution(instance);
    sol.x.s1.f1 = 100; // inv 50 > cap 20 → 30廃棄
    const b = evaluate(instance, sol, ctx);
    expect(b.shortage.r4).toBe(38);
    expect(b.disposed.f1).toBe(30);
  });
});
