# Skyreon Data Migration Tool

Skyreon internal tool for uploading Excel/CSV files, defining dynamic target schemas per column, validating every row, and exporting success and error output files.

## Stack

- **Backend:** FastAPI, pandas, openpyxl
- **Frontend:** Next.js, TypeScript, shadcn/ui, Tailwind CSS
- **Storage:** In-memory job/upload state with short-lived temp files (no database)

## Quick start

### Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## GitHub login (push changes)

If `git push` fails with `could not read Username for 'https://github.com'`, log in once:

```bash
./scripts/github-login.sh
git push -u origin master
```

The script installs GitHub CLI (`gh`) if needed, opens browser login, and configures git credentials.

## Workflow

1. Upload a `.csv`, `.xlsx`, or `.xls` file
2. Configure the target schema per column (types, constraints, PK, uniqueness, regex, enum, etc.)
3. Optionally save/load the schema as JSON for repeat migrations
4. Run migration — background job with progress polling
5. Download `success.xlsx` / `success.csv` and `errors.xlsx` / `errors.csv`

For files with 500K+ rows, output defaults to CSV (no Excel row limit).

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/upload` | Upload file, return columns + sample rows + row count |
| POST | `/api/migrate` | Start migration (multipart: `upload_id`, `schema` JSON) |
| GET | `/api/migrate/status/{job_id}` | Poll job progress and error breakdown |
| GET | `/api/download/success/{job_id}` | Download success file |
| GET | `/api/download/errors/{job_id}` | Download errors file |
| GET | `/api/download/both/{job_id}` | Download both files as ZIP |

## Tests

```bash
cd backend
source .venv/bin/activate
pytest tests/ -q
```

## Project layout

```
backend/
  main.py           # FastAPI app and /api/* routes
  validation.py     # Pure validate_row / transform_row logic
  services.py       # File parsing, streaming migration runner
  models.py         # Pydantic request/response models
  state.py          # In-memory upload/job store
  tmp/uploads/      # Short-lived uploaded files and outputs

frontend/
  src/app/                      # Upload, schema builder, results pages
  src/components/               # Schema column card UI
  src/lib/api.ts                # API client
  src/lib/types.ts              # Shared types + schema helpers
```
