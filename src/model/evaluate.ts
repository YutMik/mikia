import type { Breakdown, Instance, Solution, Violation, WeekContext } from "./types";

/**
 * 週次評価の共通純関数。Manual / SA / MIP のすべてがこの1関数でスコアを計算する。
 * 制約違反は「不可能」にせず、超過分を違反ペナルティに換算して利益から引く
 * （ゲームとして操作を止めないため）。
 * 金額はすべて整数円に丸めて返す。
 */
export function evaluate(instance: Instance, solution: Solution, ctx: WeekContext): Breakdown {
  const violations: Violation[] = [];

  let harvestCost = 0;
  let rawTransportCost = 0;

  // 供給制約: Σ_f x[s][f] ≤ H_s
  for (const s of instance.sites) {
    let shipped = 0;
    for (const f of instance.factories) {
      const v = solution.x[s.id]?.[f.id] ?? 0;
      shipped += v;
      harvestCost += s.harvestCost * v;
      rawTransportCost += instance.rawCost[s.id][f.id] * v;
    }
    if (shipped > s.supply + 1e-9) {
      violations.push({
        kind: "supply",
        target: s.id,
        amount: shipped - s.supply,
        label: `${s.name}: 供給上限 ${s.supply}m³ を ${Math.ceil(shipped - s.supply)}m³ 超過`,
      });
    }
  }

  // 生産量 prod[f] = Σ_s x[s][f] / α、能力制約 prod[f] ≤ K_f
  const production: Record<string, number> = {};
  let productionCost = 0;
  for (const f of instance.factories) {
    let rawIn = 0;
    for (const s of instance.sites) {
      rawIn += solution.x[s.id]?.[f.id] ?? 0;
    }
    const prod = rawIn / instance.alpha;
    production[f.id] = prod;
    productionCost += f.prodCost * prod;
    if (prod > f.capacity + 1e-9) {
      violations.push({
        kind: "capacity",
        target: f.id,
        amount: prod - f.capacity,
        label: `${f.name}: 生産能力 ${f.capacity}u を ${Math.ceil(prod - f.capacity)}u 超過`,
      });
    }
  }

  // 積載制約 y ≤ Q·z、トラック固定費
  let truckCost = 0;
  for (const f of instance.factories) {
    for (const r of instance.retailers) {
      const y = solution.y[f.id]?.[r.id] ?? 0;
      const z = solution.z[f.id]?.[r.id] ?? 0;
      truckCost += instance.truckCost[f.id][r.id] * z;
      const cap = instance.truckCap * z;
      if (y > cap + 1e-9) {
        violations.push({
          kind: "truckLoad",
          target: `${f.id}-${r.id}`,
          amount: y - cap,
          label: `${f.name}→${r.name}: 積載量 ${cap}u (${z}台) を ${Math.ceil(y - cap)}u 超過`,
        });
      }
    }
  }

  // 在庫収支 inv[f] = inv0 + prod − Σ_r y。負なら違反、容量超過分は廃棄。
  const endInventory: Record<string, number> = {};
  const disposed: Record<string, number> = {};
  let holdingCost = 0;
  let disposalCost = 0;
  for (const f of instance.factories) {
    let shippedOut = 0;
    for (const r of instance.retailers) {
      shippedOut += solution.y[f.id]?.[r.id] ?? 0;
    }
    let inv = (ctx.inv0[f.id] ?? 0) + production[f.id] - shippedOut;
    if (inv < -1e-9) {
      violations.push({
        kind: "inventory",
        target: f.id,
        amount: -inv,
        label: `${f.name}: 在庫にない ${Math.ceil(-inv)}u を出荷（在庫不足）`,
      });
      inv = 0;
    }
    const cap = ctx.invCap[f.id] ?? f.invCap;
    let disp = 0;
    if (inv > cap + 1e-9) {
      disp = inv - cap;
      disposalCost += instance.disposalCost * disp;
      inv = cap;
    }
    disposed[f.id] = disp;
    endInventory[f.id] = inv;
    holdingCost += instance.holdCost * inv;
  }

  // 需要充足: 到着分を売上、足りない分を欠品ペナルティ。過剰供給分は売れず廃棄扱い（売上0）。
  const shortage: Record<string, number> = {};
  let revenue = 0;
  let shortageCost = 0;
  for (const r of instance.retailers) {
    let arrived = 0;
    for (const f of instance.factories) {
      arrived += solution.y[f.id]?.[r.id] ?? 0;
    }
    const demand = ctx.demand[r.id] ?? r.demand;
    const sold = Math.min(arrived, demand);
    const u = Math.max(0, demand - arrived);
    shortage[r.id] = u;
    revenue += instance.price * sold;
    shortageCost += instance.shortagePenalty * u;
  }

  const violationCost = violations.reduce(
    (acc, v) => acc + instance.violationPenalty * v.amount,
    0,
  );

  const round = (v: number) => Math.round(v);
  const b: Breakdown = {
    revenue: round(revenue),
    harvestCost: round(harvestCost),
    rawTransportCost: round(rawTransportCost),
    productionCost: round(productionCost),
    truckCost: round(truckCost),
    holdingCost: round(holdingCost),
    shortageCost: round(shortageCost),
    disposalCost: round(disposalCost),
    violationCost: round(violationCost),
    profit: 0,
    production,
    endInventory,
    shortage,
    disposed,
    violations,
  };
  b.profit =
    b.revenue -
    b.harvestCost -
    b.rawTransportCost -
    b.productionCost -
    b.truckCost -
    b.holdingCost -
    b.shortageCost -
    b.disposalCost -
    b.violationCost;
  return b;
}

/** 空の解（全アーク0） */
export function emptySolution(instance: Instance): Solution {
  const x: Solution["x"] = {};
  for (const s of instance.sites) {
    x[s.id] = {};
    for (const f of instance.factories) x[s.id][f.id] = 0;
  }
  const y: Solution["y"] = {};
  const z: Solution["z"] = {};
  for (const f of instance.factories) {
    y[f.id] = {};
    z[f.id] = {};
    for (const r of instance.retailers) {
      y[f.id][r.id] = 0;
      z[f.id][r.id] = 0;
    }
  }
  return { x, y, z };
}

export function cloneSolution(sol: Solution): Solution {
  return JSON.parse(JSON.stringify(sol)) as Solution;
}

/** インスタンスの基準需要・容量から WeekContext を作る（Sandbox 用） */
export function baseContext(instance: Instance): WeekContext {
  const inv0: Record<string, number> = {};
  const invCap: Record<string, number> = {};
  for (const f of instance.factories) {
    inv0[f.id] = 0;
    invCap[f.id] = f.invCap;
  }
  const demand: Record<string, number> = {};
  for (const r of instance.retailers) demand[r.id] = r.demand;
  return { inv0, demand, invCap };
}
