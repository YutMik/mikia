import type { GameEvent, Instance, Scenario, WeekContext } from "./types";

/** mulberry32 — 再現性のための軽量 seeded RNG */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 指定週にアクティブなイベント一覧（duration を考慮） */
export function activeEvents(scenario: Scenario, week: number): GameEvent[] {
  return scenario.events.filter((e) => week >= e.week && week < e.week + e.duration);
}

/** 指定週に「開始」するイベント（カード表示用） */
export function startingEvents(scenario: Scenario, week: number): GameEvent[] {
  return scenario.events.filter((e) => e.week === week);
}

/**
 * イベントエンジン: type 文字列でハンドラをディスパッチする。
 * 新イベントは handlers に1関数足すだけで追加できる。
 */
type EventHandler = (ctx: WeekContext, e: GameEvent, instance: Instance) => void;

const handlers: Record<GameEvent["type"], EventHandler> = {
  demand_spike: (ctx, e) => {
    if (ctx.demand[e.target] !== undefined) {
      ctx.demand[e.target] = Math.round(ctx.demand[e.target] * (e.multiplier ?? 1));
    }
  },
  storage_overflow: (ctx, e) => {
    if (ctx.invCap[e.target] !== undefined) {
      ctx.invCap[e.target] = Math.floor(ctx.invCap[e.target] * (e.multiplier ?? 0.5));
    }
  },
  road_closure: () => {
    // 拡張枠: 特定アークのコスト3倍。cost 側は Instance を書き換える必要があるため
    // 現状は WeekContext 経由では未対応（イベント追加時にここへ実装）。
  },
  supply_shortage: () => {
    // 拡張枠: H_s 半減。同上。
  },
};

/**
 * 週の WeekContext を構築する: 基準需要 → 揺らぎ（seeded） → イベント適用。
 */
export function buildWeekContext(
  instance: Instance,
  scenario: Scenario,
  week: number,
  inv0: Record<string, number>,
): WeekContext {
  const rng = mulberry32(scenario.seed * 1000 + week);
  const jitter = scenario.demandJitter * (scenario.jitterOverride?.[String(week)] ?? 1);
  const demand: Record<string, number> = {};
  for (const r of instance.retailers) {
    const factor = 1 + (rng() * 2 - 1) * jitter;
    demand[r.id] = Math.max(1, Math.round(r.demand * factor));
  }
  const invCap: Record<string, number> = {};
  for (const f of instance.factories) invCap[f.id] = f.invCap;

  const ctx: WeekContext = { inv0: { ...inv0 }, demand, invCap };
  for (const e of activeEvents(scenario, week)) {
    handlers[e.type]?.(ctx, e, instance);
  }
  return ctx;
}
