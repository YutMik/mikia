/**
 * 外部ベンチマーク（輸送問題インスタンス）を MIKIA の 3-2-4 トポロジーへ縮約変換する。
 *
 * 入力フォーマット（OR-Library 輸送問題系の素朴なテキスト）:
 *   m n            … 供給ノード数 m・需要ノード数 n
 *   a_1 … a_m      … 供給量
 *   b_1 … b_n      … 需要量
 *   c_11 … c_1n    … コスト行列（m行n列、空白区切り。改行位置は自由）
 *
 * 変換手順（設計書 §6.1）:
 *   1. 供給ノードを平均コストベクトルの類似度で3クラスタに集約、需要ノードを4クラスタに集約
 *   2. コスト行列は集約グループ間の平均、供給量・需要量は合計
 *   3. 需要合計が週次95unit程度になるよう線形スケール
 *   4. 元インスタンス名・シード・スケール係数を provenance に記録
 *
 * 使い方:
 *   npx tsx scripts/convert_benchmark.ts <input.txt> <output.json> [--seed 42] [--name "Bench Easy"]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const TARGET_WEEKLY_DEMAND = 95;
const N_SITES = 3;
const N_FACTORIES = 2;
const N_RETAILERS = 4;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** k-means（1次元特徴 = 平均コスト）による素朴なクラスタリング */
function cluster(features: number[], k: number, rng: () => number): number[][] {
  const n = features.length;
  if (n <= k) return Array.from({ length: n }, (_, i) => [i]);
  let centers = Array.from({ length: k }, () => features[Math.floor(rng() * n)]);
  let assign: number[] = new Array(n).fill(0);
  for (let it = 0; it < 50; it++) {
    assign = features.map((f) => {
      let best = 0;
      for (let c = 1; c < k; c++) {
        if (Math.abs(f - centers[c]) < Math.abs(f - centers[best])) best = c;
      }
      return best;
    });
    centers = centers.map((_, c) => {
      const members = features.filter((_, i) => assign[i] === c);
      return members.length > 0 ? members.reduce((a, b) => a + b, 0) / members.length : centers[c];
    });
  }
  const groups: number[][] = Array.from({ length: k }, () => []);
  assign.forEach((c, i) => groups[c].push(i));
  // 空クラスタは最大クラスタから1つ移す
  for (const g of groups) {
    if (g.length === 0) {
      const biggest = groups.reduce((a, b) => (a.length >= b.length ? a : b));
      g.push(biggest.pop()!);
    }
  }
  return groups;
}

function main() {
  const args = process.argv.slice(2);
  const positional = args.filter((a) => !a.startsWith("--"));
  if (positional.length < 2) {
    console.error("Usage: npx tsx scripts/convert_benchmark.ts <input> <output.json> [--seed N] [--name NAME]");
    process.exit(1);
  }
  const [inputPath, outputPath] = positional;
  const seed = Number(args[args.indexOf("--seed") + 1] || 42);
  const nameIdx = args.indexOf("--name");
  const name = nameIdx >= 0 ? args[nameIdx + 1] : `Bench — ${basename(inputPath)}`;
  const rng = mulberry32(seed);

  const nums = readFileSync(inputPath, "utf8")
    .split(/[\s,]+/)
    .filter((t) => t.length > 0)
    .map(Number);
  const [m, n] = [nums[0], nums[1]];
  const supply = nums.slice(2, 2 + m);
  const demand = nums.slice(2 + m, 2 + m + n);
  const cost: number[][] = [];
  for (let i = 0; i < m; i++) {
    cost.push(nums.slice(2 + m + n + i * n, 2 + m + n + (i + 1) * n));
  }

  // 1. クラスタリング（供給→3、需要→4）
  const supplyGroups = cluster(cost.map((row) => row.reduce((a, b) => a + b, 0) / n), N_SITES, rng);
  const demandGroups = cluster(
    Array.from({ length: n }, (_, j) => cost.reduce((a, row) => a + row[j], 0) / m),
    N_RETAILERS,
    rng,
  );

  // 2. 集約: 供給/需要は合計、コストはグループ間平均
  const aggSupply = supplyGroups.map((g) => g.reduce((a, i) => a + supply[i], 0));
  const aggDemand = demandGroups.map((g) => g.reduce((a, j) => a + demand[j], 0));
  const aggCost = supplyGroups.map((sg) =>
    demandGroups.map((dg) => {
      let sum = 0;
      for (const i of sg) for (const j of dg) sum += cost[i][j];
      return sum / (sg.length * dg.length);
    }),
  );

  // 3. スケール正規化（需要合計 → 95 unit/週）
  const scale = TARGET_WEEKLY_DEMAND / aggDemand.reduce((a, b) => a + b, 0);
  const demands = aggDemand.map((d) => Math.max(5, Math.round(d * scale)));
  const total = demands.reduce((a, b) => a + b, 0);
  // 供給は原木換算（α=2）で需要よりややタイトに（合計需要×2×1.3程度）
  const supplyScale = (total * 2 * 1.3) / aggSupply.reduce((a, b) => a + b, 0);
  const supplies = aggSupply.map((s) => Math.max(20, Math.round(s * supplyScale)));
  // 輸送コストは 50〜200 のレンジへ線形スケール
  const flat = aggCost.flat();
  const [cMin, cMax] = [Math.min(...flat), Math.max(...flat)];
  const scaleCost = (c: number) =>
    Math.round(50 + (cMax > cMin ? ((c - cMin) / (cMax - cMin)) * 150 : 75));

  const siteNames = ["北の森", "湖畔", "山麓"];
  const retailNames = ["都心店", "郊外店", "港町店", "新興店"];
  const instance = {
    id: basename(outputPath).replace(/\.json$/, ""),
    name,
    sites: supplies.map((s, i) => ({
      id: `s${i + 1}`,
      name: siteNames[i],
      supply: s,
      harvestCost: 300 + Math.round(rng() * 150),
    })),
    factories: [
      { id: "f1", name: "第一工場", capacity: Math.round(total * 0.63), prodCost: 800, invCap: Math.round(total * 0.42) },
      { id: "f2", name: "第二工場", capacity: Math.round(total * 0.47), prodCost: 700, invCap: Math.round(total * 0.32) },
    ],
    retailers: demands.map((d, j) => ({ id: `r${j + 1}`, name: retailNames[j], demand: d })),
    // 3×4 の集約コストを 3×2（原木側）と 2×4（製品側）へ射影:
    // 原木側 = 各供給グループの安い方2列、製品側 = 供給側平均を工場差で揺らした値
    rawCost: Object.fromEntries(
      supplies.map((_, i) => [
        `s${i + 1}`,
        Object.fromEntries(
          [0, 1].map((f) => [`f${f + 1}`, scaleCost(aggCost[i][f % N_RETAILERS])]),
        ),
      ]),
    ),
    truckCost: Object.fromEntries(
      [0, 1].map((f) => [
        `f${f + 1}`,
        Object.fromEntries(
          demands.map((_, j) => [
            `r${j + 1}`,
            500 + Math.round((scaleCost(aggCost[f % N_SITES][j]) / 200) * 1000),
          ]),
        ),
      ]),
    ),
    alpha: 2.0,
    holdCost: 50,
    truckCap: 10,
    price: 3500,
    shortagePenalty: 1200,
    disposalCost: 800,
    violationPenalty: 2000,
    provenance: {
      source: basename(inputPath),
      seed,
      scale: Number(scale.toFixed(6)),
      notes: `converted by convert_benchmark.ts: ${m}x${n} → ${N_SITES}-${N_FACTORIES}-${N_RETAILERS}, cost range→[50,200]`,
    },
  };

  writeFileSync(outputPath, JSON.stringify(instance, null, 2) + "\n", "utf8");
  console.log(`wrote ${outputPath} (demand total=${total}u/week, seed=${seed})`);
}

main();
