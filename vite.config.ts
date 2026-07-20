import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // GitHub Pages のプロジェクトページでは BASE_PATH=/<リポジトリ名>/ を指定
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  worker: {
    format: "es",
  },
});
