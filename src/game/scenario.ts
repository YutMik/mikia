import type { Scenario } from "../model/types";

/** 週次効率スコア: MIP最適利益に対するプレイヤー利益の比（%）。100%が理論最適 */
export function efficiencyScore(playerProfit: number, optProfit: number): number {
  if (optProfit > 0) {
    return Math.max(0, Math.min(150, Math.round((playerProfit / optProfit) * 100)));
  }
  // 最適でも赤字の週（厳しいイベント週）は、最適以上なら100%扱い
  return playerProfit >= optProfit ? 100 : 0;
}

/** シナリオ終了時のスター判定（平均効率%で判定） */
export function starRating(scenario: Scenario, avgEfficiency: number): 0 | 1 | 2 | 3 {
  const [s1, s2, s3] = scenario.starThresholds;
  if (avgEfficiency >= s3) return 3;
  if (avgEfficiency >= s2) return 2;
  if (avgEfficiency >= s1) return 1;
  return 0;
}

/** その週のティザー文言（あれば） */
export function teaserFor(scenario: Scenario, week: number): string | null {
  return scenario.teaser?.[String(week)] ?? null;
}
