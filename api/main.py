"""MIKIA 計算エンジンAPI。

POST /solve に {instance, ctx} を投げると MIP 最適解を返す。
フロントエンド（GitHub Pages 等の静的ホスト）から CORS 越しに呼ばれる想定。

起動: uvicorn main:app --port 8000   （api/ ディレクトリで）

個人サイト向けの多重防御（無料枠のコスト・悪用防止）:
  1. IPごとに1日 PER_IP_DAILY_LIMIT 回まで（既定 5/day）
  2. サーバー全体で1日 GLOBAL_DAILY_LIMIT 回まで（IP偽装・分散アクセスへの保険）
  3. APP_TOKEN が設定されていれば、フロントが送る X-Mikia-Token ヘッダーと照合
     （クライアントバンドルに焼き込む前提の"抑止力"であり真の秘密鍵ではない）
Render/Cloud Run等のプロキシ背後での実IP取得は Dockerfile 側の
`uvicorn --proxy-headers --forwarded-allow-ips` に依存する。これが無いと
全リクエストがプロキシの1つのIPとして見え、1で全員が早々にブロックされる。
"""

import os
from collections import defaultdict
from datetime import date

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from solver import solve_week

app = FastAPI(title="MIKIA solver API", version="0.1.0")

# --- CORS: デプロイ時は ALLOWED_ORIGINS="https://<user>.github.io" のように絞る ---
origins = os.environ.get("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# --- 1. IPごとの1日上限 ---
limiter = Limiter(key_func=get_remote_address, default_limits=[])
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
PER_IP_LIMIT = os.environ.get("PER_IP_DAILY_LIMIT", "5/day")

# --- 2. サーバー全体の1日上限（プロセス内メモリ。再起動でリセットされるが
#        個人サイトの脅威モデルでは許容 — 悪用者が新しい枠を得るにはコールド
#        スタートを挟む必要があり、それ自体が抑止になる） ---
GLOBAL_DAILY_LIMIT = int(os.environ.get("GLOBAL_DAILY_LIMIT", "50"))
_global_counter: dict[str, int] = defaultdict(int)


def _check_global_cap() -> None:
    today = date.today().isoformat()
    if _global_counter[today] >= GLOBAL_DAILY_LIMIT:
        raise HTTPException(status_code=429, detail="サーバー全体の本日の利用上限に達しました")
    _global_counter[today] += 1


# --- 3. 共有トークン（未設定ならチェックをスキップ。ローカル開発用） ---
APP_TOKEN = os.environ.get("APP_TOKEN")


def _check_token(request: Request) -> None:
    if APP_TOKEN and request.headers.get("x-mikia-token") != APP_TOKEN:
        raise HTTPException(status_code=401, detail="invalid or missing token")


class SolveRequest(BaseModel):
    instance: dict
    ctx: dict


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.post("/solve")
@limiter.limit(PER_IP_LIMIT)
def solve(request: Request, req: SolveRequest) -> dict:
    _check_token(request)
    _check_global_cap()
    try:
        return solve_week(req.instance, req.ctx)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
