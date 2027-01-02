# Casting Defects

Corrective-action cases for casting rejections, from report to closure. A standalone app: it shares no
code, settings or data with anything else in this repository, so the folder can be moved elsewhere as is.

1. Report a defect. Each case gets an action number, `IAN-P<plant>-<year>-<number>`.
2. Supply the data the checklist asks for. It depends on the defects selected (`server/catalogue.py`).
3. Claude ranks the likely causes and suggests actions.
4. Mark what was done, then record the result.
5. Satisfactory: close the case. Not satisfactory: the next plan uses everything tried so far.

## Run

```bash
cd web && npm install && npm run build
cd ../server && pip install -r requirements.txt
export APP_API_KEY=choose-a-key ANTHROPIC_API_KEY=...
uvicorn main:app                 # open http://localhost:8000
```

Or with Docker, from this folder:

```bash
docker build -t casting-defects .
docker run -p 8000:8000 -v casting-data:/data -e APP_API_KEY=... -e ANTHROPIC_API_KEY=... casting-defects
```

To develop, run `uvicorn main:app --reload` in `server` and `npm run dev` in `web` (http://localhost:5173).
Tests: `pip install -r requirements-dev.txt && python -m pytest` in `server`. They need no API key.

## Data

Cases and uploads are stored in `DATA_DIR` (SQLite plus files). Keep it on a persistent disk and back it
up. Run a single server process. `render.yaml` sets this up on Render (Blueprint path `casting-defects/render.yaml`).
