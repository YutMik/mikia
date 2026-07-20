import type { Instance, Solution, WeekContext } from "./types";
import { emptySolution } from "./evaluate";

/**
 * SA の解表現は z（トラック台数ベクトル）のみ。
 * z から y（製品輸送）・必要生産量・x（原木配分）を貪欲に復元する。
 * 原木側は輸送コスト最小の貪欲配分で LP 的に自明なため探索空間から外す（設計書 §3.3）。
 */
export function expandFromTrucks(
  instance: Instance,
  z: Record<string, Record<string, number>>,
  ctx: WeekContext,
): Solution {
  const sol = emptySolution(instance);
  for (const f of instance.factories) {
    for (const r of instance.retailers) {
      sol.z[f.id][r.id] = z[f.id]?.[r.id] ?? 0;
    }
  }

  // 工場ごとの供給可能量 = 週初在庫 + 実際に生産できる量（原木供給の制約も見る）
  const totalRawSupply = instance.sites.reduce((a, s) => a + s.supply, 0);
  let rawBudget = totalRawSupply; // 全体の原木残量（貪欲に消費）
  const avail: Record<string, number> = {};
  for (const f of instance.factories) {
    const maxProdByRaw = rawBudget / instance.alpha;
    const prodCap = Math.min(f.capacity, maxProdByRaw);
    avail[f.id] = (ctx.inv0[f.id] ?? 0) + prodCap;
  }

  // y の割当: 各販売店ごとに、単位あたり見込みコストが安い工場から積載上限まで割り当てる。
  // 単位コスト ≈ 生産コスト + 平均原木コスト×α（在庫から出す場合も近似として同じ扱い）
  const unitCost = (fId: string): number => {
    const f = instance.factories.find((x) => x.id === fId)!;
    let bestRaw = Infinity;
    for (const s of instance.sites) {
      const c = s.harvestCost + instance.rawCost[s.id][fId];
      if (c < bestRaw) bestRaw = c;
    }
    return f.prodCost + bestRaw * instance.alpha;
  };

  const retailerOrder = [...instance.retailers].sort(
    (a, b) => (ctx.demand[b.id] ?? b.demand) - (ctx.demand[a.id] ?? a.demand),
  );
  for (const r of retailerOrder) {
    let need = ctx.demand[r.id] ?? r.demand;
    const factories = [...instance.factories].sort((a, b) => unitCost(a.id) - unitCost(b.id));
    for (const f of factories) {
      if (need <= 0) break;
      const loadCap = instance.truckCap * sol.z[f.id][r.id];
      const amount = Math.min(need, loadCap, avail[f.id]);
      if (amount > 0) {
        sol.y[f.id][r.id] = Math.floor(amount);
        avail[f.id] -= sol.y[f.id][r.id];
        need -= sol.y[f.id][r.id];
      }
    }
  }

  // 必要生産量 = max(0, 出荷合計 − 週初在庫)。ただし在庫容量も考慮して
  // 「容量まで作り置き」はしない（週次静的問題では持つ理由がコスト面でないため）。
  for (const f of instance.factories) {
    let shipped = 0;
    for (const r of instance.retailers) shipped += sol.y[f.id][r.id];
    const needProd = Math.max(0, shipped - (ctx.inv0[f.id] ?? 0));
    const prod = Math.min(needProd, f.capacity, rawBudget / instance.alpha);
    // 原木必要量を輸送コスト最小の伐採所から貪欲に割り当てる
    let rawNeed = prod * instance.alpha;
    const sites = [...instance.sites].sort(
      (a, b) =>
        a.harvestCost + instance.rawCost[a.id][f.id] - (b.harvestCost + instance.rawCost[b.id][f.id]),
    );
    for (const s of sites) {
      if (rawNeed <= 1e-9) break;
      const already = instance.factories.reduce((acc, ff) => acc + (sol.x[s.id][ff.id] ?? 0), 0);
      const room = s.supply - already;
      const take = Math.min(rawNeed, room);
      if (take > 0) {
        sol.x[s.id][f.id] += take;
        rawNeed -= take;
        rawBudget -= take;
      }
    }
    // 原木が足りず生産できない分は y を減らす（実行可能性を保つ）
    const shortProd = rawNeed / instance.alpha;
    if (shortProd > 1e-9) {
      let toCut = Math.ceil(shortProd);
      for (const r of [...instance.retailers].reverse()) {
        if (toCut <= 0) break;
        const cut = Math.min(toCut, sol.y[f.id][r.id]);
        sol.y[f.id][r.id] -= cut;
        toCut -= cut;
      }
    }
  }

  return sol;
}
