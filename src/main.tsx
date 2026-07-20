import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import { useGameStore } from "./game/store";
import tutorialData from "../data/instances/tutorial.json";
import type { InstanceFile } from "./model/types";

// 初期状態: Sandbox（チュートリアル）をロードしてから描画する
useGameStore.getState().loadInstance(tutorialData as unknown as InstanceFile, "sandbox");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
