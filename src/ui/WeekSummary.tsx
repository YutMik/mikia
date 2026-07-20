import { useMemo } from "react";
import { useGameStore, useScenarioResult } from "../game/store";
import { evaluate } from "../model/evaluate";

const yen = (v: number) => `¥${v.toLocaleString("ja-JP")}`;

/** 週次結果の内訳表 + 効率スコア履歴 + シナリオ終了時のスター */
export default function WeekSummary() {
  const { instance, solution, ctx, history } = useGameStore();
  const result = useScenarioResult();
  const b = useMemo(() => evaluate(instance, solution, ctx), [instance, solution, ctx]);

  const rows: [string, number, boolean][] = [
    ["売上", b.revenue, false],
    ["伐採", -b.harvestCost, false],
    ["原木輸送", -b.rawTransportCost, false],
    ["生産", -b.productionCost, false],
    ["トラック固定費", -b.truckCost, false],
    ["在庫保管", -b.holdingCost, false],
    ["欠品ペナルティ", -b.shortageCost, b.shortageCost > 0],
    ["廃棄", -b.disposalCost, b.disposalCost > 0],
    ["違反ペナルティ", -b.violationCost, b.violationCost > 0],
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section>
        <h3 className="font-display font-bold text-sm mb-2">今週のコスト内訳（見込み）</h3>
        <table className="w-full text-xs">
          <tbody>
            {rows.map(([label, v, warn]) => (
              <tr key={label} className="border-b border-ink/10">
                <td className="py-0.5">{label}</td>
                <td className={`tnum text-right ${warn ? "text-warn font-bold" : v > 0 ? "text-forest" : ""}`}>
                  {yen(v)}
                </td>
              </tr>
            ))}
            <tr>
              <td className="py-1 font-bold">利益</td>
              <td className={`tnum text-right font-bold ${b.profit >= 0 ? "text-gold" : "text-warn"}`}>
                {yen(b.profit)}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3 className="font-display font-bold text-sm mb-2">週次履歴</h3>
        {history.length === 0 ? (
          <p className="text-xs text-ink/40">
            まだ実績なし。[Advance Week ▶] で1週目を確定しよう。
          </p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-ink/30 text-left">
                <th className="py-0.5">週</th>
                <th>解法</th>
                <th className="text-right">利益</th>
                <th className="text-right">MIP最適</th>
                <th className="text-right">効率</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.week} className="border-b border-ink/10">
                  <td className="py-0.5 tnum">W{r.week}</td>
                  <td className="uppercase text-[10px]">{r.solverKind}</td>
                  <td className={`tnum text-right ${r.breakdown.profit < 0 ? "text-warn" : ""}`}>
                    {yen(r.breakdown.profit)}
                  </td>
                  <td className="tnum text-right text-ink/50">{yen(r.optProfit)}</td>
                  <td className={`tnum text-right font-bold ${r.efficiency >= 100 ? "text-forest" : ""}`}>
                    {r.efficiency}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {result && (
          <div className="mt-3 border-2 border-gold rounded-sm p-3 text-center">
            <div className="text-2xl" aria-label={`${result.stars}つ星`}>
              {"★".repeat(result.stars)}
              {"☆".repeat(3 - result.stars)}
            </div>
            <p className="text-xs mt-1">
              シナリオ完走！ 平均効率 <span className="tnum font-bold">{result.avgEff}%</span> ／ 累積利益{" "}
              <span className="tnum font-bold text-gold">{yen(result.cumulativeProfit)}</span>
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
