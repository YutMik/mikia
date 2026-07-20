FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

# Render / Cloud Run 等は $PORT を注入してくる
ENV PORT=8000
# --proxy-headers: プロキシ背後で X-Forwarded-For から実クライアントIPを復元する。
# これが無いとIPごとのレート制限が「プロキシの1つのIP」に対してしか効かず、
# 実質的に全ユーザー合算で5回/日になってしまう（悪用防止の要）。
CMD uvicorn main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips="*"
