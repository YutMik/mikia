import { describe, expect, it } from "vitest";
import GLPK from "glpk.js";
import tutorial from "../../data/instances/tutorial.json";
import type { Instance } from "../model/types";
import { baseContext, evaluate } from "../model/evaluate";
import { buildModel, extractSolution } from "./mipModel";

const instance = tutorial as unknown as Instance;

describe("MIP model (glpk.js)", () => {
  it("tutorial インスタンスで最適解が出て、違反ゼロ・黒字になる", async () => {
    const glpk = await GLPK();
    const ctx = baseContext(instance);
    const model = buildModel(instance, ctx, glpk);
    const result = await glpk.solve(model, { msglev: glpk.GLP_MSG_OFF });
    expect(result.result.status).toBe(glpk.GLP_OPT);

    const sol = extractSolution(instance, result.result.vars);
    const b = evaluate(instance, sol, ctx);
    expect(b.violations).toHaveLength(0);
    expect(b.profit).toBeGreaterThan(0);

    // glpk の目的値は売上定数項 p·ΣD を除いた値なので、足し戻すと evaluate と一致する
    const totalDemand = instance.retailers.reduce((a, r) => a + (ctx.demand[r.id] ?? 0), 0);
    const glpkProfit = result.result.z + instance.price * totalDemand;
    expect(Math.abs(glpkProfit - b.profit)).toBeLessThanOrEqual(2);
  });

  it("需要急増週（r4×2.5）でも解け、在庫持ち越しを活用できる", async () => {
    const glpk = await GLPK();
    const ctx = baseContext(instance);
    ctx.demand.r4 = Math.round(15 * 2.5);
    ctx.inv0.f2 = 20; // 事前に積んだバッファ
    const model = buildModel(instance, ctx, glpk);
    const result = await glpk.solve(model, { msglev: glpk.GLP_MSG_OFF });
    expect(result.result.status).toBe(glpk.GLP_OPT);
    const sol = extractSolution(instance, result.result.vars);
    const b = evaluate(instance, sol, ctx);
    expect(b.violations).toHaveLength(0);
  });
});
