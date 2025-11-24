from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from typing import List
from gdrive_client import get_drive_service, list_files, group_duplicates, trash_files
from logger_config import logger
from email_notifier import send_email_smtp
from auth import TOKEN_PATH, get_auth_url, exchange_code_for_token, get_credentials
import time
import os

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000")
BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8000")

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DeleteRequest(BaseModel):
    file_ids: List[str]


@app.get("/scan")
def scan():
    svc = get_drive_service()
    files = list_files(svc)
    groups = group_duplicates(files)
    logger.info(f"Scanned {len(files)} files, found {len(groups)} duplicate groups")
    return {"total_files": len(files), "duplicate_groups": groups}


@app.post("/delete")
def delete(req: DeleteRequest, background_tasks: BackgroundTasks):
    svc = get_drive_service()
    try:
        trash_files(svc, req.file_ids)
        log_entry = {"time": time.time(), "deleted_ids": req.file_ids}
        logs_dir = os.path.join(os.path.dirname(__file__), "logs")
        os.makedirs(logs_dir, exist_ok=True)
        with open(os.path.join(logs_dir, "deletions.log"), "a", encoding="utf-8") as f:
            f.write(str(log_entry) + "\n")

        # Get the authenticated Drive user's email and send a notification
        try:
            about = svc.about().get(fields="user(emailAddress)").execute()
            drive_email = about.get("user", {}).get("emailAddress")
        except Exception:
            drive_email = None

        if drive_email:
            background_tasks.add_task(
                send_email_smtp,
                os.environ.get("SMARTDRIVE_SMTP_USER", "youremail@gmail.com"),
                os.environ.get("SMARTDRIVE_SMTP_PASS", "app_password"),
                drive_email,
                "SmartDrive Cleanup Report",
                f"Deleted files: {req.file_ids}",
            )
        return {"status": "ok", "deleted": req.file_ids}
    except Exception as e:
        logger.exception("delete failed")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/logout")
def logout():
    try:
        if os.path.exists(TOKEN_PATH):
            os.remove(TOKEN_PATH)
        logger.info("Token file deleted, user will be asked to re-authenticate on next scan")
        return {"status": "logged_out"}
    except Exception as e:
        logger.exception("logout failed")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/auth/start")
def auth_start():
    try:
        redirect_uri = f"{BACKEND_URL}/auth/callback"
        auth_url = get_auth_url(redirect_uri)
        return RedirectResponse(auth_url)
    except Exception as e:
        logger.exception("auth_start failed")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/auth/callback")
def auth_callback(code: str = None, state: str = None):
    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")
    try:
        redirect_uri = f"{BACKEND_URL}/auth/callback"
        creds = exchange_code_for_token(code, redirect_uri)
        if not creds:
            raise HTTPException(status_code=400, detail="Failed to exchange code for token")
        return RedirectResponse(url=FRONTEND_URL)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("auth_callback failed")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/auth/status")
def auth_status():
    creds = get_credentials()
    if not creds:
        return {"authenticated": False}
    try:
        svc = get_drive_service()
        about = svc.about().get(fields="user(displayName,emailAddress)").execute()
        user = about.get("user", {}) if about else {}
        return {
            "authenticated": True,
            "user": {
                "email": user.get("emailAddress"),
                "name": user.get("displayName") or user.get("emailAddress"),
            },
        }
    except Exception as e:
        logger.exception("auth_status failed")
        raise HTTPException(status_code=500, detail=str(e))
