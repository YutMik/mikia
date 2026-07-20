/// <reference lib="webworker" />
import GLPK from "glpk.js";
import type { Instance, MIPError, MIPResult, WeekContext } from "../model/types";
import { buildModel, extractSolution } from "./mipModel";
import { evaluate } from "../model/evaluate";

/**
 * MIP worker: {start} → {done | error} の単純往復。
 * glpk.js (GLPK 4.65 WASM) を worker 内で初期化する。
 */

interface StartMsg {
  type: "start";
  instance: Instance;
  ctx: WeekContext;
}

const glpkPromise = GLPK();

self.onmessage = async (ev: MessageEvent<StartMsg>) => {
  const msg = ev.data;
  if (msg.type !== "start") return;
  try {
    const glpk = await glpkPromise;
    const model = buildModel(msg.instance, msg.ctx, glpk);
    const result = await glpk.solve(model, { msglev: glpk.GLP_MSG_OFF });
    const status = result.result.status;
    if (status !== glpk.GLP_OPT && status !== glpk.GLP_FEAS) {
      const err: MIPError = { type: "error", message: `MIP status=${status} (解なし)` };
      self.postMessage(err);
      return;
    }
    const solution = extractSolution(msg.instance, result.result.vars);
    const breakdown = evaluate(msg.instance, solution, msg.ctx);
    const done: MIPResult = {
      type: "done",
      solution,
      profit: breakdown.profit,
      status: status === glpk.GLP_OPT ? "optimal" : "feasible",
    };
    self.postMessage(done);
  } catch (e) {
    const err: MIPError = { type: "error", message: String(e) };
    self.postMessage(err);
  }
};
