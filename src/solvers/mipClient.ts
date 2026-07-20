import type { Instance, MIPError, MIPResult, Solution, WeekContext } from "../model/types";
import { evaluate } from "../model/evaluate";

/**
 * MIP求解クライアント。
 * - `VITE_MIP_API_URL` が設定されていれば Python ソルバーAPI（FastAPI + PuLP/CBC）へ POST
 * - 未設定、またはAPI呼び出しに失敗した場合はブラウザ内 glpk.js (WASM) worker にフォールバック
 * どちらの経路でも、返ってきた解を共通評価関数 evaluate() に通した利益を採用する
 * （スコア計算の基準をフロントと完全一致させるため）。
 *
 * APIのレート制限（429）に達した場合もWASMへフォールバックする。これはAPI側の
 * コスト・悪用防止のための制限であり、プレイヤーの手を止める必要はないため
 * （WASM側は誰が何回叩いても無料）。
 */

const API_URL: string | undefined = import.meta.env.VITE_MIP_API_URL;
const API_TOKEN: string | undefined = import.meta.env.VITE_MIP_API_TOKEN;

async function solveViaApi(instance: Instance, ctx: WeekContext): Promise<MIPResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${API_URL!.replace(/\/$/, "")}/solve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(API_TOKEN ? { "X-Mikia-Token": API_TOKEN } : {}),
      },
      body: JSON.stringify({ instance, ctx }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`solver API ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { solution: Solution; status: string };
    const breakdown = evaluate(instance, data.solution, ctx);
    return { type: "done", solution: data.solution, profit: breakdown.profit, status: data.status };
  } finally {
    clearTimeout(timeout);
  }
}

/** ブラウザ内 glpk.js (WASM) worker。1回の求解ごとに使い捨てる */
function solveViaWorker(instance: Instance, ctx: WeekContext): Promise<MIPResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./mip.worker.ts", import.meta.url), {
      type: "module",
    });
    const timeout = setTimeout(() => {
      worker.terminate();
      reject(new Error("MIP solve timeout (10s)"));
    }, 10_000);
    worker.onmessage = (ev: MessageEvent<MIPResult | MIPError>) => {
      clearTimeout(timeout);
      worker.terminate();
      if (ev.data.type === "done") resolve(ev.data);
      else reject(new Error(ev.data.message));
    };
    worker.onerror = (e) => {
      clearTimeout(timeout);
      worker.terminate();
      reject(new Error(e.message));
    };
    worker.postMessage({ type: "start", instance, ctx });
  });
}

export async function solveMIP(instance: Instance, ctx: WeekContext): Promise<MIPResult> {
  if (API_URL) {
    try {
      return await solveViaApi(instance, ctx);
    } catch (e) {
      console.warn("[mip] solver API failed, falling back to WASM worker:", e);
    }
  }
  return solveViaWorker(instance, ctx);
}
