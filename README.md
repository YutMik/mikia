# MIKIA — Forest to Furniture

木を切り、家具を作り、街へ届ける。サプライチェーン最適化で遊ぶ小さな作品。

伐採所(3) → 工場(2) → 販売店(4) の木製家具サプライチェーンを、**手動 / MIP / 焼きなまし(SA)** の3つの解法で最適化して、累積利益を伸ばすブラウザゲームです。全部ブラウザ内で動きます。

## How to Play

1. 森から工場へ木材を流す 🌲→🏭 （スライダーで原木輸送量を決める）
2. 工場から店へ家具を運ぶ 🏭→🏪 （トラック台数🚚と積載量を決める）
3. [Advance Week ▶] で1週間が動き、利益が積み上がる
4. 行き詰まったら **MIP** に訊く。遊びたくなったら **SA** の温度をいじる

- **Sandbox**: イベントなしの静的問題。ソルバー遊び場
- **Scenario**: 10週の「Birch Rush」。イベントが起こる。スター評価つき ★★★
- **Benchmark**: 変換済みインスタンスJSONを読み込んで挑戦

## How to Enjoy

- SAの温度スライダーを**実行中に**動かしてみてください。高温では解が踊り、
  冷やすと静かに結晶します。あなたの手で焼きなましてください
- MIPスコア100%は理論最適。まず手動で90%を目指すのが通の遊び方
- Week 4、新興店で何かが起こります。在庫を持つべきか、持たざるべきか
- 制約違反はゲームオーバーではなく、オレンジ色の点滅と違反ペナルティで返ってきます。
  赤字もまた学び

## Under the Hood

- **MIP**: GLPK 4.65 (WASM, [glpk.js](https://github.com/jvail/glpk.js)) — トラック台数が整数変数の週次利益最大化MIPを厳密に解く
- **SA**: 自作TypeScript。解表現はトラック台数ベクトル8次元、原木側は貪欲復元。
  **ライブ温度制御**つき（Web Worker内で実行、進捗をストリーム）
- 評価関数は純関数 `evaluate()` 1箇所に集約し、Manual/SA/MIPで共用
- Vite + React + TypeScript + Zustand + Recharts + Tailwind CSS

```
npm install
npm run dev      # 開発サーバー
npm test         # evaluate / greedy / MIP / SA のユニットテスト
npm run build    # 本番ビルド（GitHub Pages / Vercel等にそのままデプロイ可）
```

## Python ソルバーAPI（オプション構成）

MIP求解をブラウザ内WASMではなく Python ラッパー（PuLP + CBC）のAPIで行う構成にも対応しています。
`api/` に FastAPI 製のソルバーAPIがあり、フロントは環境変数でエンドポイントを切り替えます:

```
# API起動（別ターミナル）
cd api
pip install -r requirements.txt
uvicorn main:app --port 8000

# フロントをAPIモードで起動
VITE_MIP_API_URL=http://localhost:8000 npm run dev
```

- `VITE_MIP_API_URL` 未設定時、またはAPIが落ちている時は、自動でブラウザ内 glpk.js (WASM) に
  フォールバックします（オフラインでも壊れない）
- SA は作品の核であるライブ温度操作のレイテンシ要件のため、常にブラウザ内で実行します
- どちらの経路でも返ってきた解は共通の `evaluate()` で採点するため、スコアは完全に一致します
- デプロイ: フロントは GitHub Pages（`.github/workflows/deploy-pages.yml` 同梱。リポジトリ変数
  `MIP_API_URL` にAPIのURLを設定）、APIは `api/Dockerfile` で Render / Cloud Run 等へ。
  APIの `ALLOWED_ORIGINS` 環境変数に `https://<user>.github.io` を設定してCORSを絞ってください

### 悪用防止・レート制限（個人サイト向け）

APIは既定で3層の防御を持ちます（`api/main.py`）:

| 環境変数 | 既定値 | 役割 |
|---|---|---|
| `PER_IP_DAILY_LIMIT` | `5/day` | IPごとの1日の呼び出し上限（`limits`ライブラリの書式。例: `10/hour`） |
| `GLOBAL_DAILY_LIMIT` | `50` | サーバー全体の1日の呼び出し上限。IP偽装・分散アクセスへの保険 |
| `APP_TOKEN` | 未設定 | 設定すると `X-Mikia-Token` ヘッダーの一致を要求。フロントは `VITE_MIP_API_TOKEN` に同じ値を焼き込む |

APIのレート制限（429）に達しても、フロントは自動でブラウザ内WASMにフォールバックしてゲームを止めません
（レート制限は「あなたのAPI費用・悪用対策」であり、プレイヤーを止めるものではない設計）。

⚠️ `APP_TOKEN`はビルド後のJSに平文で埋め込まれるため、真の秘密鍵ではなく「雑なボット・スキャナ避け」の
抑止力です。真に守りたいものがあるAPIには使わないでください。

⚠️ Render/Cloud Run等のプロキシ背後にデプロイする場合、`Dockerfile`の
`--proxy-headers --forwarded-allow-ips="*"` が無いと実クライアントIPが取れず、
IPごとの制限が「プロキシの1IP」に対してしか効かなくなる点に注意（同梱のDockerfileは対応済み）。

### デプロイ手順（Render・無料枠）

個人サイト用途なら [Render](https://render.com) の Free プランが手軽です。ほとんど使われない前提なら
15分アイドルでスリープする挙動もむしろ好都合（コールドスタートは数十秒かかりますが、その間もWASM
フォールバックでゲームは遊べます）。

1. リポジトリをGitHubにpush
2. Renderでアカウント作成（GitHub連携）→ New → Web Service → このリポジトリを選択
3. Root Directory に `面談シミュレーション/グリッド_ケーススタディ/sampleapp/mikia/api` を指定
   （Dockerfileを自動検出）
4. Environment Variables に以下を設定:
   - `ALLOWED_ORIGINS` = `https://<あなたのGitHubユーザー名>.github.io`
   - `APP_TOKEN` = 適当なランダム文字列（例: `openssl rand -hex 16`）
   - 必要なら `PER_IP_DAILY_LIMIT` / `GLOBAL_DAILY_LIMIT` を上書き
5. デプロイ完了後に割り当てられるURL（`https://xxxx.onrender.com`）を控える
6. GitHubリポジトリの Settings → Secrets and variables → Actions で:
   - Variables に `MIP_API_URL` = 手順5のURL
   - Secrets に `MIP_API_TOKEN` = 手順4の `APP_TOKEN` と同じ値
7. Settings → Pages → Source を "GitHub Actions" に設定し、`main`にpushしてワークフローを走らせる

コールドスタート（Renderのスリープからの復帰）が気になる場合は、常時起動できて無料枠が手厚い
[Google Cloud Run](https://cloud.run)（月200万リクエスト無料・スケールtoゼロ）が代替候補です。
ただし請求先アカウントの登録がRenderより一手間かかります。Cloud Runを使う場合は
`--max-instances=1` を指定してください（複数インスタンスに分散するとメモリ内カウンタが
インスタンスごとに独立してしまい、レート制限の合計値が実質的に緩くなるため）。

## Benchmark instances

外部ベンチマーク（輸送問題インスタンス）を 3-2-4 トポロジーへ縮約変換して遊べます:

```
npx tsx scripts/convert_benchmark.ts <入力ファイル> <出力.json> [--seed 42] [--name "Bench Easy"]
```

再配布可能なライセンスが確認できたデータのみ `data/instances/` に同梱する方針です。
OR-Library (Beasley) 等ライセンス不明のデータは同梱せず、各自取得して変換してください。
変換パラメータは出力JSONの `provenance` フィールドに記録されます。

## Credits

- MIPソルバー: [glpk.js](https://github.com/jvail/glpk.js) (GPL-3.0) / GLPK 4.65
- ベンチマークデータ出典: （変換して同梱する際にここへ記載）

## License

MIT（同梱コードについて。依存ライブラリは各ライセンスに従います）
