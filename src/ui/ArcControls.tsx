import { useGameStore } from "../game/store";

/** 手動モードのスライダー/ステッパー群。触ると solverKind が manual に切り替わる */
export default function ArcControls() {
  const { instance, solution, ctx, setArcX, setArcY, setArcZ } = useGameStore();

  return (
    <div className="space-y-4 text-sm">
      <section>
        <h3 className="font-display font-bold text-forest mb-1.5 flex items-center gap-1">
          <span aria-hidden>1.</span> 原木を流す 🌲→🏭
        </h3>
        <div className="space-y-1">
          {instance.sites.map((s) =>
            instance.factories.map((f) => {
              const v = solution.x[s.id]?.[f.id] ?? 0;
              return (
                <label key={`${s.id}${f.id}`} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-xs">{s.name}→{f.name}</span>
                  <input
                    type="range"
                    min={0}
                    max={s.supply}
                    step={2}
                    value={v}
                    onChange={(e) => setArcX(s.id, f.id, Number(e.target.value))}
                    className="flex-1 accent-(--color-forest)"
                  />
                  <span className="tnum w-14 text-right text-xs">{Math.round(v)}m³</span>
                </label>
              );
            }),
          )}
        </div>
      </section>

      <section>
        <h3 className="font-display font-bold text-ink mb-1.5 flex items-center gap-1">
          <span aria-hidden>2.</span> 家具を運ぶ 🏭→🏪
        </h3>
        <div className="space-y-1.5">
          {instance.factories.map((f) =>
            instance.retailers.map((r) => {
              const y = solution.y[f.id]?.[r.id] ?? 0;
              const z = solution.z[f.id]?.[r.id] ?? 0;
              const cap = instance.truckCap * z;
              const demand = ctx.demand[r.id] ?? r.demand;
              return (
                <div key={`${f.id}${r.id}`} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-xs">{f.name}→{r.name}</span>
                  <div className="flex items-center border border-ink/30 rounded">
                    <button
                      type="button"
                      aria-label="トラックを減らす"
                      className="px-1.5 hover:bg-ink/10 disabled:opacity-30"
                      disabled={z <= 0}
                      onClick={() => setArcZ(f.id, r.id, z - 1)}
                    >
                      −
                    </button>
                    <span className="tnum px-1 text-xs w-9 text-center">🚚{z}</span>
                    <button
                      type="button"
                      aria-label="トラックを増やす"
                      className="px-1.5 hover:bg-ink/10"
                      onClick={() => setArcZ(f.id, r.id, z + 1)}
                    >
                      ＋
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(cap, instance.truckCap)}
                    step={1}
                    value={y}
                    onChange={(e) => setArcY(f.id, r.id, Number(e.target.value))}
                    className="flex-1 accent-(--color-ink)"
                    aria-label={`${f.name}から${r.name}への輸送量`}
                  />
                  <span className={`tnum w-16 text-right text-xs ${y > cap ? "text-warn font-bold" : ""}`}>
                    {Math.round(y)}/{cap}u
                  </span>
                  <span className="tnum text-[10px] text-ink/50 w-10 text-right">需{demand}</span>
                </div>
              );
            }),
          )}
        </div>
      </section>
    </div>
  );
}
