import type { Instance, Solution, WeekContext } from "../model/types";

/**
 * glpk.js 用の LP/MIP モデルを生成する純関数（worker から分離してテスト可能に）。
 * 変数: x_s_f, y_f_r, z_f_r(整数), u_r, inv_f, prod_f — すべて非負。
 * 目的: 利益最大化。売上の定数項 p·ΣD は目的関数から外し、解の評価は evaluate() で行う。
 */

// glpk.js の定数（GLP_UP=3, GLP_LO=2, GLP_FX=5, GLP_DB=4）を数値で埋め込むと
// バージョン差異が怖いので、呼び出し側から glpk オブジェクトの定数を受け取る。
export interface GlpkConstants {
  GLP_UP: number;
  GLP_LO: number;
  GLP_FX: number;
  GLP_DB: number;
  GLP_MAX: number;
}

export function buildModel(instance: Instance, ctx: WeekContext, K: GlpkConstants) {
  type Term = { name: string; coef: number };
  const objective: Term[] = [];
  const subjectTo: {
    name: string;
    vars: Term[];
    bnds: { type: number; ub: number; lb: number };
  }[] = [];
  const generals: string[] = [];

  const vx = (s: string, f: string) => `x_${s}_${f}`;
  const vy = (f: string, r: string) => `y_${f}_${r}`;
  const vz = (f: string, r: string) => `z_${f}_${r}`;
  const vu = (r: string) => `u_${r}`;
  const vinv = (f: string) => `inv_${f}`;
  const vprod = (f: string) => `prod_${f}`;

  // 目的関数係数（最大化）
  for (const s of instance.sites) {
    for (const f of instance.factories) {
      objective.push({
        name: vx(s.id, f.id),
        coef: -(s.harvestCost + instance.rawCost[s.id][f.id]),
      });
    }
  }
  for (const f of instance.factories) {
    objective.push({ name: vprod(f.id), coef: -f.prodCost });
    objective.push({ name: vinv(f.id), coef: -instance.holdCost });
    for (const r of instance.retailers) {
      objective.push({ name: vz(f.id, r.id), coef: -instance.truckCost[f.id][r.id] });
      generals.push(vz(f.id, r.id));
    }
  }
  for (const r of instance.retailers) {
    // u が1増えると売上 p を失い、ペナルティ ρ を払う
    objective.push({ name: vu(r.id), coef: -(instance.price + instance.shortagePenalty) });
  }

  // (供給) Σ_f x[s][f] ≤ H_s
  for (const s of instance.sites) {
    subjectTo.push({
      name: `supply_${s.id}`,
      vars: instance.factories.map((f) => ({ name: vx(s.id, f.id), coef: 1 })),
      bnds: { type: K.GLP_UP, ub: s.supply, lb: 0 },
    });
  }

  for (const f of instance.factories) {
    // (生産定義) Σ_s x − α·prod = 0
    subjectTo.push({
      name: `proddef_${f.id}`,
      vars: [
        ...instance.sites.map((s) => ({ name: vx(s.id, f.id), coef: 1 })),
        { name: vprod(f.id), coef: -instance.alpha },
      ],
      bnds: { type: K.GLP_FX, ub: 0, lb: 0 },
    });
    // (生産能力) prod ≤ K_f
    subjectTo.push({
      name: `prodcap_${f.id}`,
      vars: [{ name: vprod(f.id), coef: 1 }],
      bnds: { type: K.GLP_UP, ub: f.capacity, lb: 0 },
    });
    // (在庫収支) inv − prod + Σ_r y = inv0
    subjectTo.push({
      name: `invdef_${f.id}`,
      vars: [
        { name: vinv(f.id), coef: 1 },
        { name: vprod(f.id), coef: -1 },
        ...instance.retailers.map((r) => ({ name: vy(f.id, r.id), coef: 1 })),
      ],
      bnds: { type: K.GLP_FX, ub: ctx.inv0[f.id] ?? 0, lb: ctx.inv0[f.id] ?? 0 },
    });
    // (在庫容量) inv ≤ Cap_f（イベント適用後）
    subjectTo.push({
      name: `invcap_${f.id}`,
      vars: [{ name: vinv(f.id), coef: 1 }],
      bnds: { type: K.GLP_UP, ub: ctx.invCap[f.id] ?? f.invCap, lb: 0 },
    });
    // (積載) y − Q·z ≤ 0
    for (const r of instance.retailers) {
      subjectTo.push({
        name: `load_${f.id}_${r.id}`,
        vars: [
          { name: vy(f.id, r.id), coef: 1 },
          { name: vz(f.id, r.id), coef: -instance.truckCap },
        ],
        bnds: { type: K.GLP_UP, ub: 0, lb: 0 },
      });
    }
  }

  // (需要) Σ_f y + u = D_r
  for (const r of instance.retailers) {
    const d = ctx.demand[r.id] ?? r.demand;
    subjectTo.push({
      name: `demand_${r.id}`,
      vars: [
        ...instance.factories.map((f) => ({ name: vy(f.id, r.id), coef: 1 })),
        { name: vu(r.id), coef: 1 },
      ],
      bnds: { type: K.GLP_FX, ub: d, lb: d },
    });
  }

  return {
    name: `mikia_${instance.id}`,
    objective: {
      direction: K.GLP_MAX,
      name: "profit",
      vars: objective,
    },
    subjectTo,
    generals,
  };
}

/** glpk.js の結果 (result.vars) から Solution を復元する */
export function extractSolution(
  instance: Instance,
  vars: Record<string, number>,
): Solution {
  const sol: Solution = { x: {}, y: {}, z: {} };
  for (const s of instance.sites) {
    sol.x[s.id] = {};
    for (const f of instance.factories) {
      sol.x[s.id][f.id] = clean(vars[`x_${s.id}_${f.id}`] ?? 0);
    }
  }
  for (const f of instance.factories) {
    sol.y[f.id] = {};
    sol.z[f.id] = {};
    for (const r of instance.retailers) {
      sol.y[f.id][r.id] = clean(vars[`y_${f.id}_${r.id}`] ?? 0);
      sol.z[f.id][r.id] = Math.round(vars[`z_${f.id}_${r.id}`] ?? 0);
    }
  }
  return sol;
}

function clean(v: number): number {
  // 数値誤差の掃除（1e-7 未満は0、ほぼ整数なら整数へ）
  if (Math.abs(v) < 1e-7) return 0;
  const r = Math.round(v);
  return Math.abs(v - r) < 1e-6 ? r : v;
}
