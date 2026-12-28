FROM node:24-bookworm-slim AS browser
WORKDIR /web
COPY web/ .
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci && npm run build && npm cache clean --force && rm -rf node_modules

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir -r requirements.txt && useradd -m faro && mkdir /data && chown faro /data
COPY --chown=faro:faro api/ api/
COPY --chown=faro:faro --from=browser /web/dist/ web/dist/
ENV DATABASE_URL=sqlite:////data/faro.db PYTHONDONTWRITEBYTECODE=1
USER faro
EXPOSE 8000
CMD ["uvicorn","api.main:app","--host","0.0.0.0","--port","8000"]
