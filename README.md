# SmartDrive Duplicate Cleaner

Web-based Google Drive duplicate cleaner.

## Structure

- backend/ – FastAPI app exposing /scan and /delete
- frontend/ – Next.js UI

## Quick start

1. Backend
   ```bash
   cd backend
   py -3.13 -m venv .venv
   .venv\\Scripts\\activate
   py -3.13 -m pip install -r requirements.txt
   # copy your Google Drive credentials.json into backend/
   uvicorn app:app --reload --port 8000
   ```

2. Frontend
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

3. Open http://localhost:3000 in your browser.
<<<<<<< HEAD

<!-- 
$env:SMARTDRIVE_SMTP_USER = "rajanoffical113@gmail.com"
$env:SMARTDRIVE_SMTP_PASS = "sryd siyr qlos sqea" -->

=======
>>>>>>> d0a773a8a6cc06ed52e6a6d5941755475190d7be
