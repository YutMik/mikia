/**
 * MIKIA — 型定義。
 * 数値パラメータはすべて instance JSON に外出しする（コードにマジックナンバーを書かない）。
 * 金額はすべて整数円で扱う。
 */

export interface Site {
  id: string;
  name: string;
  /** 供給上限 H_s (m³/週) */
  supply: number;
  /** 伐採コスト cH_s (¥/m³) */
  harvestCost: number;
}

export interface Factory {
  id: string;
  name: string;
  /** 生産能力 K_f (unit/週) */
  capacity: number;
  /** 生産コスト cP_f (¥/unit) */
  prodCost: number;
  /** 工場在庫容量 Cap_f (unit) */
  invCap: number;
}

export interface Retailer {
  id: string;
  name: string;
  /** 需要 D_r (unit/週) の基準値 */
  demand: number;
}

export interface Instance {
  id: string;
  name: string;
  sites: Site[];
  factories: Factory[];
  retailers: Retailer[];
  /** 原木輸送コスト cT1[s][f] (¥/m³) */
  rawCost: Record<string, Record<string, number>>;
  /** トラック固定費 cTruck[f][r] (¥/台) */
  truckCost: Record<string, Record<string, number>>;
  /** 材料変換率 α (m³/unit) */
  alpha: number;
  /** 在庫保管コスト h (¥/unit/週) */
  holdCost: number;
  /** トラック積載量 Q (unit/台) */
  truckCap: number;
  /** 販売価格 p (¥/unit) */
  price: number;
  /** 欠品ペナルティ ρ (¥/unit) */
  shortagePenalty: number;
  /** 容量超過在庫の廃棄コスト (¥/unit) */
  disposalCost: number;
  /** 手動モードの制約違反ペナルティ換算 (¥/違反1単位) */
  violationPenalty: number;
  /** ベンチマーク由来インスタンスの出典記録 */
  provenance?: {
    source: string;
    seed?: number;
    scale?: number;
    notes?: string;
  };
}

/** プレイヤー/ソルバーの1週分の意思決定 */
export interface Solution {
  /** 原木輸送量 x[s][f] (m³) */
  x: Record<string, Record<string, number>>;
  /** 製品輸送量 y[f][r] (unit) */
  y: Record<string, Record<string, number>>;
  /** トラック台数 z[f][r] (台・整数) */
  z: Record<string, Record<string, number>>;
}

/** その週の状態（在庫持ち越し・イベント適用後の需要/容量） */
export interface WeekContext {
  /** 週初在庫 inv0[f] (unit) */
  inv0: Record<string, number>;
  /** イベント・揺らぎ適用後の需要 D_r */
  demand: Record<string, number>;
  /** イベント適用後の在庫容量 Cap_f */
  invCap: Record<string, number>;
}

export interface Violation {
  kind: "supply" | "capacity" | "inventory" | "truckLoad";
  target: string;
  /** 超過量（単位は制約に依存） */
  amount: number;
  label: string;
}

/** 週次評価の内訳。Manual / SA / MIP のすべてで共用する */
export interface Breakdown {
  revenue: number;
  harvestCost: number;
  rawTransportCost: number;
  productionCost: number;
  truckCost: number;
  holdingCost: number;
  shortageCost: number;
  disposalCost: number;
  violationCost: number;
  /** 利益 = 売上 − 全コスト（違反ペナルティ込み） */
  profit: number;
  /** 生産量 prod[f] */
  production: Record<string, number>;
  /** 週末在庫（容量にクランプ後、翌週へ持ち越す値） */
  endInventory: Record<string, number>;
  /** 欠品量 u[r] */
  shortage: Record<string, number>;
  /** 廃棄量（容量超過分） */
  disposed: Record<string, number>;
  violations: Violation[];
}

export type SolverKind = "manual" | "mip" | "sa";

/** イベント定義（JSONデータ駆動） */
export interface GameEvent {
  week: number;
  type: "demand_spike" | "storage_overflow" | "road_closure" | "supply_shortage";
  target: string;
  multiplier?: number;
  duration: number;
  card: {
    title: string;
    body: string;
    hint?: string;
  };
}

export interface Scenario {
  id: string;
  name: string;
  weeks: number;
  /** 需要揺らぎ幅（例 0.2 = ±20%）。週ごとに seeded RNG で決まる */
  demandJitter: number;
  /** 揺らぎを大きくする週（週番号 → 倍率） */
  jitterOverride?: Record<string, number>;
  seed: number;
  events: GameEvent[];
  /** スター判定: 平均効率%の閾値 [★1, ★2, ★3] */
  starThresholds: [number, number, number];
  teaser?: Record<string, string>;
}

export interface InstanceFile extends Instance {
  scenario?: Scenario;
}

/** SA worker → UI の進捗メッセージ */
export interface SAProgress {
  type: "progress";
  iter: number;
  current: Solution;
  currentProfit: number;
  best: Solution;
  bestProfit: number;
  T: number;
  acceptedRate: number;
}

export interface SADone {
  type: "done";
  best: Solution;
  bestProfit: number;
  history: { iter: number; currentProfit: number; bestProfit: number; T: number }[];
}

export type SAMessage = SAProgress | SADone;

export interface MIPResult {
  type: "done";
  solution: Solution;
  profit: number;
  status: string;
}

export interface MIPError {
  type: "error";
  message: string;
}
