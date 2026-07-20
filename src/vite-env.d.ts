/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Pythonソルバー APIのベースURL（未設定ならブラウザ内WASMで求解） */
  readonly VITE_MIP_API_URL?: string;
  /** APIの X-Mikia-Token ヘッダーに送る共有トークン（雑なボット避けの抑止力） */
  readonly VITE_MIP_API_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
