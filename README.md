# TapStudy

A self-hosted study session tracker triggered by an NFC tag: tap your phone
on a tag on your desk to start a session, tap again to stop it. No app to
open, no timer to remember to start.

## Why this exists

I work an 8-hour day job and I'm learning to code on the side, which mostly
means squeezing study and practice time into evenings and weekends. Some
days that's easy, some days it isn't, and I wanted an honest, low-friction
record of how much time I was actually putting in — split between reading/
studying and hands-on coding — without having to manually start a timer
every time. A phone tap on an NFC tag felt like the lowest-friction way to
do that, so I built the tracker around it.

## How it works

1. An NFC tag is programmed (e.g. with a free NFC-writer app) to open
   `http://<host>/scan` as a URL record.
2. Tapping the tag opens that route on the phone, which fires
   `POST /api/scan` once: if there's no open session it starts one, if
   there's one running it closes it. A checkmark or stop animation confirms
   which one just happened.
3. The dashboard (`/`) shows today/weekly/streak stats, a 7-day bar chart,
   the session list, a curated daily study tip, and a short list of
   AI-generated insights about recent study patterns.

## Architecture

```mermaid
flowchart LR
    subgraph phone["Phone"]
        NFC["NFC tag\n(URL record → /scan)"]
    end

    Browser["Dashboard\n(any browser)"]

    subgraph container["tapstudy container"]
        Nginx["nginx\nserves React build,\nproxies /api"]
        Backend["Express backend"]
        PG[("PostgreSQL")]
        Nginx --> Backend
        Backend --> PG
    end

    subgraph ollamac["ollama container"]
        Ollama["qwen2.5:1.5b"]
    end

    NFC -->|"tap"| Nginx
    Browser --> Nginx
    Backend -->|"/api/insights\n/api/tips/daily"| Ollama
```

Frontend, backend, and Postgres run **in a single container**, managed by a
small bash entrypoint that starts Postgres, the Express server, and nginx as
background processes and shuts them down together on `SIGTERM`. Ollama is
the one piece kept as a separate container, since it's an official prebuilt
image rather than something this project builds.

That's a deliberate trade-off, not the "correct" multi-container setup
you'd want for a team-run production service — one Postgres-per-container
is normally an anti-pattern. It's the right call here because the whole
point is to run this on a single homelab box and move it there with as
little ceremony as possible:

```mermaid
flowchart LR
    Dev["dev machine\ndocker build"] -->|"docker save + ssh"| Homelab["homelab N100\ndocker load, up"]
    Homelab -->|Tailscale| Anywhere["phone / laptop\non any network"]
```

One image, `docker save | ssh ... | docker load`, done — no registry, no
compose file juggling multiple app services, no separate DB to provision on
the target machine.

## Making the AI insights actually trustworthy

The dashboard's weekly insights are written by a small, local LLM
(`qwen2.5:1.5b` via [Ollama](https://ollama.com)) — not for novelty, but
because I wanted the numbers in those sentences to be numbers I could
actually rely on, and small models are unreliable at arithmetic even at
`temperature: 0`. The approach that ended up working:

- **The model never computes anything.** Every number that appears in an
  insight — percentages, deltas, projected consistency, time windows — is
  computed in plain JavaScript first. The model's only job is turning an
  already-correct JSON fact object into one natural sentence.
- **One pattern, one focused prompt.** Instead of one prompt listing every
  possible stat and asking the model to pick what's relevant, each insight
  "pattern" (declining trend, productive time window, week-over-week, etc.)
  gets its own tiny prompt with only the facts it needs — handing a small
  model several numbers at once and asking it to choose was a reliable way
  to get them blended or mis-attributed.
- **Few-shot examples include the messy cases, not just the clean ones.**
  An example ending in a round number (`90 → 45 → 0`) wasn't enough to stop
  the model from mangling a non-zero-ending sequence; a second, messier
  example fixed it. The same applied to time-window formatting: without a
  second example using a narrow, awkward window, the model would sometimes
  silently convert `19:00` (24h) into a wrong 12h time.
- **A pre-computed number beats an instruction every time.** Telling the
  model "don't do arithmetic yourself" reduced but didn't eliminate
  invented numbers — it kept stating a plausible-looking but wrong total.
  The fix wasn't a stronger instruction, it was pre-computing that total in
  code and handing it over as just another fact to copy.

Before landing on this, I evaluated
[optillm](https://github.com/codelion/optillm) (inference-time techniques
like chain-of-thought reflection and code execution) to see if a smaller
model could be made reliable through better inference strategies rather
than a bigger model. It didn't fix the underlying issue — both techniques
tried reproduced the same wrong answers — so the project moved to a larger
model instead, with the fact/prompt discipline above layered on top.

The daily tip shown alongside the AI insights is deliberately **not**
LLM-generated: it's a small, curated set of study techniques grounded in
real research (Dunlosky et al., 2013; learningscientists.org;
retrievalpractice.org), picked deterministically per day/category. Letting
an LLM freely write or adapt study advice risked confidently-worded but
made-up claims about learning science, which isn't a trade-off worth making
for a one-line tip.

## Tech stack

- **Frontend** — React 19, Vite, Tailwind CSS v4, Framer Motion, Recharts
- **Backend** — Express 5, `pg` (raw SQL, no ORM), Postgres
- **AI** — [Ollama](https://ollama.com) running `qwen2.5:1.5b` locally
  by default — kept small on purpose so this runs on modest self-hosted
  hardware out of the box; override with `OLLAMA_MODEL` in `.env` if your
  box has RAM to spare
- **Deployment** — single Docker image (Postgres + Express + nginx),
  shipped to a homelab server over Tailscale

## Running with Docker

```bash
cp .env.example .env   # optional, defaults work out of the box
docker compose up -d --build
docker exec tapstudy-ollama ollama pull qwen2.5:1.5b   # first run only — or whatever OLLAMA_MODEL is set to
```

The app is served on `http://<host>:8080` (override with `HOST_PORT` in
`.env`). Database data persists in the `tapstudy_pgdata` named volume, and
the pulled model in `ollama_data`, across restarts.

To move the built image to another machine (e.g. a homelab server) without
rebuilding there:

```bash
docker save tapstudy:latest | gzip | ssh user@homelab 'gunzip | docker load'
# then on the homelab, with this repo's docker-compose.yml present:
ssh user@homelab 'cd /path/to/tapstudy && docker compose up -d'
```

## Running locally without Docker

```bash
npm install && npm run dev        # frontend, http://localhost:5173
cd backend && npm install && node index.js   # backend, needs a local Postgres
```

You'll need a local Postgres reachable via `DATABASE_URL`, with
`docker/schema.sql` applied, and (optionally) a local Ollama instance for
the AI insight/tip endpoints — everything else on the dashboard works fine
without it.

## Project structure

```
src/               React frontend (dashboard, scan page, components)
backend/           Express API + Postgres access (backend/index.js)
docker/            entrypoint.sh, nginx.conf, schema.sql (single-image build)
docker-compose.yml tapstudy + ollama services
Dockerfile         multi-stage build → one image
```
