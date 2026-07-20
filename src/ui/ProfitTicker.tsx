import { useEffect, useRef, useState } from "react";

/** 累積利益ティッカー。週確定時に600ms easeOutでカウントアップ（ヒーロー指標） */
export default function ProfitTicker({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const rafRef = useRef(0);

  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    prevRef.current = value;
    if (from === to) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(to);
      return;
    }
    const start = performance.now();
    const DURATION = 600;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value]);

  const up = value >= 0;
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-widest text-ink/50 font-display">
        Cumulative Profit
      </div>
      <div
        className={`tnum font-display font-black text-2xl sm:text-3xl leading-none ${
          up ? "text-gold" : "text-warn"
        }`}
        aria-live="polite"
      >
        ¥{display.toLocaleString("ja-JP")}
        <span className="text-sm align-middle ml-1">{up ? "▲" : "▼"}</span>
      </div>
    </div>
  );
}
