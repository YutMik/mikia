/// <reference lib="webworker" />
import type { Instance, SADone, SAProgress, WeekContext } from "../model/types";
import { expandFromTrucks } from "../model/greedyRaw";
import {
  createSAState,
  stepSA,
  type SAParams,
  type SAState,
  type TruckVector,
} from "./saCore";

/**
 * SA worker。演出のため意図的にスロットリングし（1フレーム相当ごとに CHUNK iter）、
 * 「探索を眺める」時間を作る。ライブ温度オーバーライド (setTemp) と Turbo に対応。
 */

interface StartMsg {
  type: "start";
  instance: Instance;
  ctx: WeekContext;
  initial?: TruckVector;
  params: { T0: number; gamma: number; maxIter: number };
}
interface SetTempMsg {
  type: "setTemp";
  T: number;
}
interface StopMsg {
  type: "stop";
}
interface TurboMsg {
  type: "turbo";
}
type InMsg = StartMsg | SetTempMsg | StopMsg | TurboMsg;

const CHUNK = 200; // 60fps基準で1フレーム200 iter（設計書 §5.4）
const REPORT_EVERY = 500;

let running = false;
let turbo = false;
let state: SAState | null = null;
let instance: Instance | null = null;
let ctx: WeekContext | null = null;
let params: SAParams | null = null;
let history: SADone["history"] = [];
let lastReported = 0;

function report() {
  if (!state || !instance || !ctx) return;
  const msg: SAProgress = {
    type: "progress",
    iter: state.iter,
    current: expandFromTrucks(instance, state.current, ctx),
    currentProfit: state.currentProfit,
    best: expandFromTrucks(instance, state.best, ctx),
    bestProfit: state.bestProfit,
    T: state.T,
    acceptedRate: state.tried > 0 ? state.accepted / state.tried : 0,
  };
  self.postMessage(msg);
  history.push({
    iter: state.iter,
    currentProfit: state.currentProfit,
    bestProfit: state.bestProfit,
    T: state.T,
  });
}

function finish() {
  if (!state || !instance || !ctx || !params) return;
  running = false;
  const done: SADone = {
    type: "done",
    best: expandFromTrucks(instance, state.best, ctx),
    bestProfit: state.bestProfit,
    history,
  };
  self.postMessage(done);
}

function loop() {
  if (!running || !state || !instance || !ctx || !params) return;
  const steps = turbo ? 5000 : CHUNK;
  stepSA(instance, ctx, state, params, Math.min(steps, params.maxIter - state.iter));
  if (state.iter - lastReported >= REPORT_EVERY || state.iter >= params.maxIter) {
    lastReported = state.iter;
    report();
  }
  if (state.iter >= params.maxIter) {
    finish();
    return;
  }
  // turbo中は待たず、通常時は~16msに1チャンク（探索を眺める演出）
  setTimeout(loop, turbo ? 0 : 16);
}

self.onmessage = (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  switch (msg.type) {
    case "start": {
      instance = msg.instance;
      ctx = msg.ctx;
      params = {
        T0: msg.params.T0,
        gamma: msg.params.gamma,
        maxIter: msg.params.maxIter,
        coolEvery: 50,
        seed: Date.now() & 0xffff,
      };
      state = createSAState(instance, ctx, params, msg.initial);
      history = [];
      lastReported = 0;
      running = true;
      turbo = false;
      report();
      loop();
      break;
    }
    case "setTemp": {
      // ライブ温度オーバーライド — 本作の signature 体験
      if (state) state.T = Math.max(1, msg.T);
      break;
    }
    case "turbo": {
      turbo = true;
      break;
    }
    case "stop": {
      if (running) finish();
      break;
    }
  }
};
