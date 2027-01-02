# ISC foundry tools

- **Drawings**: reads a casting drawing PDF and fills the Contract Review Sheet.
- **Defects**: corrective-action cases for casting rejections, from report to closure.

## Defect workflow

1. Report a defect. Each part gets its own action number, `IAN-P<plant>-<year>-<number>`.
2. Supply the data the checklist asks for. It depends on the defects selected (`backend/defect_catalogue.py`).
3. Claude ranks the likely causes and suggests actions.
4. Mark what was done, then record the result.
5. Satisfactory: close the case. Not satisfactory: the next plan uses everything tried so far.

## Run locally

```bash
cd backend
pip install -r requirements-dev.txt
export ANTHROPIC_API_KEY=...  APP_API_KEY=...
uvicorn main:app --reload        # http://localhost:8000
python -m pytest                 # no API key needed

cd frontend
npm install
npm run dev                      # http://localhost:5173
```

## Deploy

Cases and uploads are stored in `DATA_DIR` (SQLite plus files). It must be on a persistent disk, or
they are lost at every deploy; `render.yaml` mounts one at `/data`. Back it up. Run a single server process.

The Docker image is built from `backend/`. The Python files at the repository root are older copies and are not used.
