import { useEffect, useMemo, useRef, useState } from "react";
import { useGameStore } from "../game/store";
import { evaluate } from "../model/evaluate";
import { solveMIP } from "../solvers/mipClient";
import type { SAMessage, SolverKind } from "../model/types";
import ArcControls from "./ArcControls";
import SATrajectory, { type TrajPoint } from "./SATrajectory";

const MAX_TRAJ_POINTS = 400;

/** Manual / MIP / SA の3解法タブ + Advance Week。本作の核 */
export default function SolverPanel() {
  const store = useGameStore();
  const { instance, solution, ctx, mipSolution, advancing, finished } = store;
  const [tab, setTab] = useState<SolverKind>("manual");
  const breakdown = useMemo(() => evaluate(instance, solution, ctx), [instance, solution, ctx]);

  // ---- MIP ----
  const [mipBusy, setMipBusy] = useState(false);
  const [mipErr, setMipErr] = useState<string | null>(null);
  const runMip = async () => {
    setMipBusy(true);
    setMipErr(null);
    try {
      const res = await solveMIP(instance, ctx);
      store.setMipSolution(res.solution, res.profit);
    } catch (e) {
      setMipErr(String(e));
    } finally {
      setMipBusy(false);
    }
  };

  // ---- SA ----
  const workerRef = useRef<Worker | null>(null);
  const [saRunning, setSaRunning] = useState(false);
  const [traj, setTraj] = useState<TrajPoint[]>([]);
  const [T0, setT0] = useState(8000);
  const [gamma, setGamma] = useState(0.98);
  const [maxIter, setMaxIter] = useState(20000);
  const [liveT, setLiveT] = useState(8000);
  const [saBest, setSaBest] = useState<number | null>(null);
  const [acceptRate, setAcceptRate] = useState(0);

  useEffect(() => () => workerRef.current?.terminate(), []);
  // 週が変わったらSAの状態はリセット
  useEffect(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setSaRunning(false);
    setTraj([]);
    setSaBest(null);
  }, [ctx]);

  const startSA = () => {
    workerRef.current?.terminate();
    const worker = new Worker(new URL("../solvers/sa.worker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;
    setTraj([]);
    setSaBest(null);
    setSaRunning(true);
    setLiveT(T0);
    worker.onmessage = (ev: MessageEvent<SAMessage>) => {
      const msg = ev.data;
      if (msg.type === "progress") {
        setTraj((prev) => {
          const next = [
            ...prev,
            { iter: msg.iter, currentProfit: msg.currentProfit, bestProfit: msg.bestProfit, T: msg.T },
          ];
          return next.length > MAX_TRAJ_POINTS ? next.filter((_, i) => i % 2 === 0) : next;
        });
        setSaBest(msg.bestProfit);
        setAcceptRate(msg.acceptedRate);
        setLiveT(msg.T);
        // ネットワーク図が現在解に追従して脈動する（signature演出）
        store.applySolution(msg.current, "sa");
      } else {
        setSaRunning(false);
        setSaBest(msg.bestProfit);
        store.applySolution(msg.best, "sa");
      }
    };
    worker.postMessage({
      type: "start",
      instance,
      ctx,
      initial: solution.z,
      params: { T0, gamma, maxIter },
    });
  };
  const stopSA = () => workerRef.current?.postMessage({ type: "stop" });
  const turboSA = () => workerRef.current?.postMessage({ type: "turbo" });
  const overrideTemp = (T: number) => {
    setLiveT(T);
    workerRef.current?.postMessage({ type: "setTemp", T });
  };

  const tabs: { id: SolverKind; label: string }[] = [
    { id: "manual", label: "Manual" },
    { id: "mip", label: "MIP" },
    { id: "sa", label: "SA" },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* タブ */}
      <div className="flex border-2 border-ink rounded-sm overflow-hidden font-display font-bold text-sm">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex-1 py-1.5 ${
              tab === t.id ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-ink/10"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 今週の見込み利益 */}
      <div className="flex items-baseline justify-between border-b border-ink/20 pb-2">
        <span className="text-xs text-ink/60">今週の見込み利益</span>
        <span className={`tnum font-display font-bold text-xl ${breakdown.profit >= 0 ? "text-ink" : "text-warn"}`}>
          ¥{breakdown.profit.toLocaleString("ja-JP")}
        </span>
      </div>
      {breakdown.violations.length > 0 && (
        <ul className="text-xs text-warn space-y-0.5">
          {breakdown.violations.map((v, i) => (
            <li key={i}>⚠ {v.label}</li>
          ))}
        </ul>
      )}

      {tab === "manual" && <ArcControls />}

      {tab === "mip" && (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-ink/60 leading-relaxed">
            ブラウザ内 GLPK (WASM) が今週の厳密最適解を出します。答え合わせにどうぞ。
          </p>
          <button
            type="button"
            onClick={runMip}
            disabled={mipBusy}
            className="w-full py-2 font-display font-bold bg-blueprint text-paper rounded-sm hover:opacity-90 disabled:opacity-40"
          >
            {mipBusy ? "求解中…" : "MIPで解く 🔷"}
          </button>
          {mipErr && <p className="text-xs text-warn">{mipErr}</p>}
          {mipSolution && (
            <div className="border border-blueprint/40 rounded-sm p-2 space-y-2">
              <div className="flex justify-between text-xs">
                <span>MIP最適利益</span>
                <span className="tnum font-bold text-blueprint">
                  ¥{mipSolution.profit.toLocaleString("ja-JP")}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span>あなたの解</span>
                <span className="tnum">¥{breakdown.profit.toLocaleString("ja-JP")}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>効率スコア</span>
                <span className="tnum font-bold">
                  {mipSolution.profit > 0
                    ? Math.round((breakdown.profit / mipSolution.profit) * 100)
                    : 100}
                  %
                </span>
              </div>
              <button
                type="button"
                onClick={() => store.applySolution(mipSolution.solution, "mip")}
                className="w-full py-1.5 text-xs font-display font-bold border-2 border-blueprint text-blueprint rounded-sm hover:bg-blueprint hover:text-paper"
              >
                この解を使う
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "sa" && (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-ink/60 leading-relaxed">
            焼きなまし法。実行中に温度をいじると探索が暴れたり收束したりします。あなたの手で焼きなましてください。
          </p>
          {!saRunning ? (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0">初期温度 T0</span>
                <input
                  type="range"
                  min={100}
                  max={30000}
                  step={100}
                  value={T0}
                  onChange={(e) => setT0(Number(e.target.value))}
                  className="flex-1 accent-(--color-blueprint)"
                />
                <span className="tnum w-14 text-right">{T0}</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0">冷却率 γ</span>
                <input
                  type="range"
                  min={0.9}
                  max={0.999}
                  step={0.001}
                  value={gamma}
                  onChange={(e) => setGamma(Number(e.target.value))}
                  className="flex-1 accent-(--color-blueprint)"
                />
                <span className="tnum w-14 text-right">{gamma.toFixed(3)}</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0">イテレーション</span>
                <input
                  type="range"
                  min={5000}
                  max={50000}
                  step={5000}
                  value={maxIter}
                  onChange={(e) => setMaxIter(Number(e.target.value))}
                  className="flex-1 accent-(--color-blueprint)"
                />
                <span className="tnum w-14 text-right">{maxIter / 1000}k</span>
              </label>
              <button
                type="button"
                onClick={startSA}
                className="w-full py-2 font-display font-bold bg-forest text-paper rounded-sm hover:opacity-90"
              >
                Start 🔥
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {/* ライブ温度オーバーライド — 削らない（作品の核） */}
              <label className="block">
                <span className="text-xs font-bold text-warn">🌡 温度（ライブ操作可）</span>
                <input
                  type="range"
                  min={1}
                  max={30000}
                  step={50}
                  value={Math.round(liveT)}
                  onChange={(e) => overrideTemp(Number(e.target.value))}
                  className="w-full h-6 accent-(--color-warn)"
                />
                <span className="tnum text-xs">{Math.round(liveT)}</span>
                <span className="tnum text-xs text-ink/50 ml-3">
                  受理率 {(acceptRate * 100).toFixed(0)}%
                </span>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={turboSA}
                  className="flex-1 py-1.5 text-xs font-display font-bold border-2 border-ink rounded-sm hover:bg-ink hover:text-paper"
                >
                  Turbo ⏩
                </button>
                <button
                  type="button"
                  onClick={stopSA}
                  className="flex-1 py-1.5 text-xs font-display font-bold border-2 border-warn text-warn rounded-sm hover:bg-warn hover:text-paper"
                >
                  Stop ⏹
                </button>
              </div>
            </div>
          )}
          <SATrajectory data={traj} />
          {saBest !== null && (
            <div className="flex justify-between text-xs">
              <span>SAベスト利益</span>
              <span className="tnum font-bold text-forest">¥{saBest.toLocaleString("ja-JP")}</span>
            </div>
          )}
          {saBest !== null && mipSolution && mipSolution.profit > 0 && (
            <div className="flex justify-between text-xs">
              <span>MIP最適とのギャップ</span>
              <span className="tnum">
                {(((mipSolution.profit - saBest) / mipSolution.profit) * 100).toFixed(1)}%
              </span>
            </div>
          )}
        </div>
      )}

      {/* Advance Week */}
      <button
        type="button"
        onClick={() => void store.advanceWeek()}
        disabled={advancing || finished || saRunning}
        className="mt-1 w-full py-3 font-display font-black text-lg bg-gold text-paper rounded-sm hover:opacity-90 disabled:opacity-40"
      >
        {advancing ? "集計中…" : "Advance Week ▶"}
      </button>
      {store.error && <p className="text-xs text-warn">{store.error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={store.clearSolution}
          className="flex-1 py-1 text-xs border border-ink/30 rounded-sm hover:bg-ink/10"
        >
          解をクリア
        </button>
        <button
          type="button"
          onClick={store.reset}
          className="flex-1 py-1 text-xs border border-ink/30 rounded-sm hover:bg-ink/10"
        >
          最初から
        </button>
      </div>
    </div>
  );
}
