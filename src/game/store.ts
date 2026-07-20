import { create } from "zustand";
import type {
  Breakdown,
  GameEvent,
  Instance,
  InstanceFile,
  Scenario,
  Solution,
  SolverKind,
  WeekContext,
} from "../model/types";
import { baseContext, emptySolution, evaluate } from "../model/evaluate";
import { buildWeekContext, startingEvents } from "../model/events";
import { solveMIP } from "../solvers/mipClient";
import { efficiencyScore, starRating, teaserFor } from "./scenario";

export type GameMode = "sandbox" | "scenario" | "benchmark";

export interface WeekRecord {
  week: number;
  solverKind: SolverKind;
  breakdown: Breakdown;
  optProfit: number;
  efficiency: number;
}

interface GameStore {
  mode: GameMode;
  instance: Instance;
  scenario: Scenario | null;
  week: number;
  ctx: WeekContext;
  solution: Solution;
  solverKind: SolverKind;
  cumulativeProfit: number;
  history: WeekRecord[];
  finished: boolean;
  advancing: boolean;
  /** 今週のMIP最適（答え合わせ用・ユーザーが解いたときのみセット） */
  mipSolution: { solution: Solution; profit: number } | null;
  /** 表示待ちのイベントカード */
  pendingCards: GameEvent[];
  teaser: string | null;
  error: string | null;

  loadInstance: (file: InstanceFile, mode: GameMode) => void;
  setArcX: (s: string, f: string, v: number) => void;
  setArcY: (f: string, r: string, v: number) => void;
  setArcZ: (f: string, r: string, v: number) => void;
  applySolution: (sol: Solution, kind: SolverKind) => void;
  clearSolution: () => void;
  setMipSolution: (sol: Solution, profit: number) => void;
  advanceWeek: () => Promise<void>;
  dismissCards: () => void;
  reset: () => void;
}

function contextFor(
  instance: Instance,
  scenario: Scenario | null,
  week: number,
  inv0: Record<string, number>,
): WeekContext {
  if (scenario) return buildWeekContext(instance, scenario, week, inv0);
  const ctx = baseContext(instance);
  ctx.inv0 = { ...inv0 };
  return ctx;
}

function zeroInv(instance: Instance): Record<string, number> {
  const inv: Record<string, number> = {};
  for (const f of instance.factories) inv[f.id] = 0;
  return inv;
}

export const useGameStore = create<GameStore>((set, get) => ({
  mode: "sandbox",
  instance: null as unknown as Instance, // loadInstance が必ず先に呼ばれる（App 初期化）
  scenario: null,
  week: 1,
  ctx: { inv0: {}, demand: {}, invCap: {} },
  solution: { x: {}, y: {}, z: {} },
  solverKind: "manual",
  cumulativeProfit: 0,
  history: [],
  finished: false,
  advancing: false,
  mipSolution: null,
  pendingCards: [],
  teaser: null,
  error: null,

  loadInstance: (file, mode) => {
    const scenario = mode === "scenario" ? (file.scenario ?? null) : null;
    const inv0 = zeroInv(file);
    const ctx = contextFor(file, scenario, 1, inv0);
    set({
      mode,
      instance: file,
      scenario,
      week: 1,
      ctx,
      solution: emptySolution(file),
      solverKind: "manual",
      cumulativeProfit: 0,
      history: [],
      finished: false,
      advancing: false,
      mipSolution: null,
      pendingCards: scenario ? startingEvents(scenario, 1) : [],
      teaser: scenario ? teaserFor(scenario, 1) : null,
      error: null,
    });
  },

  setArcX: (s, f, v) =>
    set((st) => {
      const sol = structuredClone(st.solution);
      sol.x[s][f] = v;
      return { solution: sol, solverKind: "manual" };
    }),
  setArcY: (f, r, v) =>
    set((st) => {
      const sol = structuredClone(st.solution);
      sol.y[f][r] = v;
      return { solution: sol, solverKind: "manual" };
    }),
  setArcZ: (f, r, v) =>
    set((st) => {
      const sol = structuredClone(st.solution);
      sol.z[f][r] = Math.max(0, Math.round(v));
      // トラックを減らしたら積載超過にならないよう y をクランプ
      const cap = st.instance.truckCap * sol.z[f][r];
      if (sol.y[f][r] > cap) sol.y[f][r] = cap;
      return { solution: sol, solverKind: "manual" };
    }),

  applySolution: (sol, kind) => set({ solution: structuredClone(sol), solverKind: kind }),
  clearSolution: () => set((st) => ({ solution: emptySolution(st.instance), solverKind: "manual" })),
  setMipSolution: (solution, profit) => set({ mipSolution: { solution, profit } }),

  advanceWeek: async () => {
    const st = get();
    if (st.advancing || st.finished) return;
    set({ advancing: true, error: null });
    try {
      const breakdown = evaluate(st.instance, st.solution, st.ctx);
      // 効率スコア用にその週のMIP最適を解く（答え合わせ済みならそれを再利用）
      let opt = st.mipSolution;
      if (opt === null) {
        const r = await solveMIP(st.instance, st.ctx);
        opt = { solution: r.solution, profit: r.profit };
      }
      const efficiency = efficiencyScore(breakdown.profit, opt.profit);
      const record: WeekRecord = {
        week: st.week,
        solverKind: st.solverKind,
        breakdown,
        optProfit: opt.profit,
        efficiency,
      };
      const nextWeek = st.week + 1;
      const finished = st.scenario ? nextWeek > st.scenario.weeks : false;
      const inv0 = breakdown.endInventory;
      const ctx = finished
        ? st.ctx
        : contextFor(st.instance, st.scenario, nextWeek, inv0);
      set({
        history: [...st.history, record],
        cumulativeProfit: st.cumulativeProfit + breakdown.profit,
        week: finished ? st.week : nextWeek,
        ctx,
        finished,
        mipSolution: null,
        advancing: false,
        pendingCards: !finished && st.scenario ? startingEvents(st.scenario, nextWeek) : [],
        teaser: !finished && st.scenario ? teaserFor(st.scenario, nextWeek) : null,
      });
    } catch (e) {
      set({ advancing: false, error: String(e) });
    }
  },

  dismissCards: () => set({ pendingCards: [], teaser: null }),

  reset: () => {
    const st = get();
    st.loadInstance(
      { ...st.instance, scenario: st.scenario ?? undefined } as InstanceFile,
      st.mode,
    );
  },
}));

/** シナリオ終了時のリザルト */
export function useScenarioResult() {
  const { history, scenario, cumulativeProfit, finished } = useGameStore();
  if (!finished || !scenario) return null;
  const avgEff =
    history.length > 0
      ? Math.round(history.reduce((a, r) => a + r.efficiency, 0) / history.length)
      : 0;
  return { avgEff, stars: starRating(scenario, avgEff), cumulativeProfit };
}
