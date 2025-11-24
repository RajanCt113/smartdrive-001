from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
from gdrive_client import get_drive_service, list_files, group_duplicates, trash_files
from logger_config import logger
from email_notifier import send_email_smtp
from auth import TOKEN_PATH
import time
import os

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
