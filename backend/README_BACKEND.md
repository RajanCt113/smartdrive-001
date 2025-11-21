# SmartDrive Backend

FastAPI backend for SmartDrive Duplicate Cleaner.

## Setup

```bash
cd backend
py -3.13 -m venv .venv
.venv\\Scripts\\activate
py -3.13 -m pip install -r requirements.txt
```

Copy your Google Drive `credentials.json` into this `backend/` folder.

## Run

```bash
uvicorn app:app --reload --port 8000
```
