# TapStudy

## Running with Docker

Frontend, backend, and Postgres run in a single container. A second
service, `ollama`, runs the local LLM that powers the AI insight card —
kept separate since it's an official public image, not something we build.

```bash
cp .env.example .env   # optional, defaults work out of the box
docker compose up -d --build
docker exec tapstudy-ollama ollama pull qwen2.5:0.5b   # first run only
```

The app is served on `http://<host>:8080` (override with `HOST_PORT` in `.env`).
Database data persists in the `tapstudy_pgdata` named volume, and the pulled
model in `ollama_data`, across restarts. `scripts/deploy.sh` does the model
pull step automatically on the homelab.

To move the built image to another machine (e.g. a homelab server) without
rebuilding there:

```bash
docker save tapstudy:latest | gzip | ssh user@homelab 'gunzip | docker load'
# then on the homelab, with this repo's docker-compose.yml present:
ssh user@homelab 'cd /path/to/tapstudy && docker compose up -d'
```

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
