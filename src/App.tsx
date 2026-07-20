import { useRef } from "react";
import { useGameStore, type GameMode } from "./game/store";
import type { InstanceFile } from "./model/types";
import NetworkMap from "./ui/NetworkMap";
import SolverPanel from "./ui/SolverPanel";
import WeekSummary from "./ui/WeekSummary";
import ProfitTicker from "./ui/ProfitTicker";
import EventCard from "./ui/EventCard";
import tutorialData from "../data/instances/tutorial.json";
import birchRushData from "../data/instances/birch-rush.json";

const MODES: { id: GameMode; label: string }[] = [
  { id: "sandbox", label: "Sandbox" },
  { id: "scenario", label: "Scenario" },
  { id: "benchmark", label: "Benchmark" },
];

export default function App() {
  const { mode, instance, scenario, week, cumulativeProfit, finished, loadInstance } =
    useGameStore();
  const fileRef = useRef<HTMLInputElement>(null);

  const switchMode = (m: GameMode) => {
    if (m === mode) return;
    if (m === "sandbox") loadInstance(tutorialData as unknown as InstanceFile, "sandbox");
    else if (m === "scenario") loadInstance(birchRushData as unknown as InstanceFile, "scenario");
    else fileRef.current?.click();
  };

  const onBenchFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const json = JSON.parse(await f.text()) as InstanceFile;
      loadInstance(json, json.scenario ? "scenario" : "benchmark");
    } catch (e) {
      alert(`インスタンスJSONの読込に失敗: ${e}`);
    }
  };

  return (
    <div className="min-h-screen max-w-6xl mx-auto p-3 sm:p-5 flex flex-col gap-4">
      <EventCard />

      {/* ヘッダー: ロゴ / 週 / 累積利益ティッカー */}
      <header className="flex flex-wrap items-end justify-between gap-3 border-b-4 border-ink pb-3">
        <div className="flex items-end gap-4">
          <h1 className="font-display font-black text-3xl tracking-tight leading-none">
            MIKIA
            <span className="block text-[10px] font-bold tracking-widest text-ink/50 uppercase">
              Forest to Furniture
            </span>
          </h1>
          <nav className="flex gap-1" aria-label="モード切替">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchMode(m.id)}
                className={`px-2.5 py-1 text-xs font-display font-bold rounded-sm border-2 border-ink ${
                  mode === m.id ? "bg-ink text-paper" : "hover:bg-ink/10"
                }`}
              >
                {m.label}
              </button>
            ))}
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => void onBenchFile(e.target.files?.[0])}
            />
          </nav>
        </div>
        <div className="flex items-end gap-5">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-widest text-ink/50 font-display">Week</div>
            <div className="tnum font-display font-bold text-2xl leading-none">
              {week}
              {scenario ? `/${scenario.weeks}` : ""}
              {finished && " ✓"}
            </div>
          </div>
          <ProfitTicker value={cumulativeProfit} />
        </div>
      </header>

      {/* 本体: ネットワーク図 + ソルバーパネル */}
      <main className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section
          className="border-2 border-ink rounded-sm p-2 bg-paper"
          aria-label="ネットワーク図"
        >
          <div className="text-[10px] uppercase tracking-widest text-ink/40 font-display px-1">
            {instance.name}
          </div>
          <NetworkMap />
        </section>
        <aside className="border-2 border-ink rounded-sm p-3 bg-paper">
          <SolverPanel />
        </aside>
      </main>

      {/* 週次サマリー */}
      <footer className="border-2 border-ink rounded-sm p-3">
        <WeekSummary />
      </footer>

      <p className="text-[10px] text-ink/40 text-center pb-2">
        MIKIA — サプライチェーン最適化で遊ぶ小さな作品。MIP: GLPK (WASM) / SA: 自作・ライブ温度制御。全部ブラウザ内で動きます。
      </p>
    </div>
  );
}
