from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from typing import List, Optional, Dict
from gdrive_client import get_drive_service, list_files, group_duplicates, trash_files, get_files_metadata
from logger_config import logger
from email_notifier import send_email_smtp
from auth import TOKEN_PATH, get_auth_url, exchange_code_for_token, get_credentials
import time
import os
import uuid
import ast
from threading import Lock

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


DELETE_JOBS: Dict[str, dict] = {}
DELETE_JOBS_LOCK = Lock()


class DeleteRequest(BaseModel):
    file_ids: List[str]
    email: Optional[str] = None


@app.get("/scan")
def scan():
    svc = get_drive_service()
    files = list_files(svc)
    groups = group_duplicates(files)
    logger.info(f"Scanned {len(files)} files, found {len(groups)} duplicate groups")
    return {"total_files": len(files), "duplicate_groups": groups}


@app.post("/delete")
def delete(req: DeleteRequest, background_tasks: BackgroundTasks):
    if not req.file_ids:
        raise HTTPException(status_code=400, detail="No file IDs provided.")

    job_id = str(uuid.uuid4())
    total = len(req.file_ids)

    with DELETE_JOBS_LOCK:
        DELETE_JOBS[job_id] = {
            "id": job_id,
            "status": "pending",
            "total": total,
            "processed": 0,
            "deleted": [],
            "failed": [],
            "error": None,
            "success": False,
        }

    background_tasks.add_task(_run_delete_job, job_id, req.file_ids, req.email)

    return {"job_id": job_id, "total": total}


def _update_delete_job_progress(job_id: str, index: int, total: int, deleted, failed):
    with DELETE_JOBS_LOCK:
        job = DELETE_JOBS.get(job_id)
        if not job:
            return
        job["processed"] = index
        job["total"] = total
        job["deleted"] = list(deleted)
        job["failed"] = list(failed)


def _run_delete_job(job_id: str, file_ids: List[str], email: Optional[str] = None):
    svc = get_drive_service()
    with DELETE_JOBS_LOCK:
        job = DELETE_JOBS.get(job_id)
        if not job:
            return
        job["status"] = "running"

    try:
        deleted_ids, failed = trash_files(
            svc,
            file_ids,
            lambda index, total, deleted, failed: _update_delete_job_progress(
                job_id, index, total, deleted, failed
            ),
        )
        if not deleted_ids and failed:
            logger.error("delete failed: no files deleted", extra={"failed": failed})
            raise Exception("Failed to delete any files.")

        log_entry = {
            "time": time.time(),
            "requested_ids": file_ids,
            "deleted_ids": deleted_ids,
            "failed_ids": failed,
        }
        logs_dir = os.path.join(os.path.dirname(__file__), "logs")
        os.makedirs(logs_dir, exist_ok=True)
        with open(os.path.join(logs_dir, "deletions.log"), "a", encoding="utf-8") as f:
            f.write(str(log_entry) + "\n")

        notify_email = (email or "").strip() or os.environ.get("SMARTDRIVE_NOTIFY_EMAIL")
        if not notify_email:
            try:
                about = svc.about().get(fields="user(emailAddress)").execute()
                notify_email = about.get("user", {}).get("emailAddress")
            except Exception:
                notify_email = None

        email_scheduled = False
        if notify_email and deleted_ids:
            files = get_files_metadata(svc, deleted_ids)
            lines = ["The following files were deleted from your Google Drive:\n"]
            for f in files:
                name = f.get("name", "(unnamed file)")
                size = f.get("size", "n/a")
                link = f.get("webViewLink", f"https://drive.google.com/file/d/{f.get('id')}/view")
                lines.append(f"- {name} ({size} bytes)\n  {link}")
            if not files:
                lines.append(str(file_ids))

            body = "\n".join(lines)

            try:
                send_email_smtp(
                    os.environ.get("SMARTDRIVE_SMTP_USER", "youremail@gmail.com"),
                    os.environ.get("SMARTDRIVE_SMTP_PASS", "app_password"),
                    notify_email,
                    "SmartDrive Cleanup Report",
                    body,
                )
                email_scheduled = True
            except Exception:
                logger.exception("failed to send cleanup email")

        with DELETE_JOBS_LOCK:
            job = DELETE_JOBS.get(job_id)
            if job:
                job["status"] = "completed"
                job["processed"] = len(file_ids)
                job["total"] = len(file_ids)
                job["deleted"] = deleted_ids
                job["failed"] = failed
                job["success"] = email_scheduled
    except Exception as e:
        logger.exception("delete failed")
        with DELETE_JOBS_LOCK:
            job = DELETE_JOBS.get(job_id)
            if job:
                job["status"] = "error"
                job["error"] = str(e)


@app.get("/delete/status/{job_id}")
def delete_status(job_id: str):
    with DELETE_JOBS_LOCK:
        job = DELETE_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        total = job.get("total") or 0
        processed = job.get("processed") or 0
        percent = int((processed / total) * 100) if total else 0

        return {
            "job_id": job.get("id"),
            "status": job.get("status"),
            "progress": {
                "processed": processed,
                "total": total,
                "percent": percent,
            },
            "deleted": job.get("deleted", []),
            "failed": job.get("failed", []),
            "error": job.get("error"),
            "success": job.get("success", False),
        }


@app.post("/notify-duplicates")
def notify_duplicates(req: DeleteRequest, background_tasks: BackgroundTasks):
    svc = get_drive_service()
    try:
        # Determine which email address to notify about duplicates.
        notify_email = (req.email or "").strip() or os.environ.get("SMARTDRIVE_NOTIFY_EMAIL")
        if not notify_email:
            try:
                about = svc.about().get(fields="user(emailAddress)").execute()
                notify_email = about.get("user", {}).get("emailAddress")
            except Exception:
                notify_email = None

        email_scheduled = False
        if notify_email:
            # Build a detailed email body for duplicates (no deletion)
            files = get_files_metadata(svc, req.file_ids)
            lines = ["The following files appear to be duplicates in your Google Drive (no files were deleted):\n"]
            for f in files:
                name = f.get("name", "(unnamed file)")
                size = f.get("size", "n/a")
                link = f.get("webViewLink", f"https://drive.google.com/file/d/{f.get('id')}/view")
                lines.append(f"- {name} ({size} bytes)\n  {link}")
            if not files:
                lines.append(str(req.file_ids))

            body = "\n".join(lines)

            background_tasks.add_task(
                send_email_smtp,
                os.environ.get("SMARTDRIVE_SMTP_USER", "youremail@gmail.com"),
                os.environ.get("SMARTDRIVE_SMTP_PASS", "app_password"),
                notify_email,
                "SmartDrive Duplicate Report",
                body,
            )
            email_scheduled = True

        return {"status": "ok", "notified": req.file_ids, "success": email_scheduled}
    except Exception as e:
        logger.exception("notify_duplicates failed")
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

@app.get("/deleted")
def list_deleted(limit: int = 200):
    logs_dir = os.path.join(os.path.dirname(__file__), "logs")
    path = os.path.join(logs_dir, "deletions.log")
    if not os.path.exists(path):
        return {"items": []}
    try:
        with open(path, "r", encoding="utf-8") as f:
            lines = f.readlines()
        id_time_pairs = []
        for line in reversed(lines):
            line = line.strip()
            if not line:
                continue
            try:
                entry = ast.literal_eval(line)
            except Exception:
                continue
            ts = entry.get("time")
            for fid in (entry.get("deleted_ids") or []):
                id_time_pairs.append((fid, ts))
        seen = set()
        final_pairs = []
        for fid, ts in id_time_pairs:
            if fid in seen:
                continue
            seen.add(fid)
            final_pairs.append((fid, ts))
            if len(final_pairs) >= max(1, min(1000, limit)):
                break
        ids = [fid for fid, _ in final_pairs]
        svc = get_drive_service()
        meta = get_files_metadata(svc, ids) if ids else []
        meta_map = {m.get("id"): m for m in meta}
        image_exts = (".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".tiff", ".heic", ".heif")
        items = []
        for fid, ts in final_pairs:
            m = meta_map.get(fid, {"id": fid})
            name = (m.get("name") or "")
            if name and not name.lower().endswith(image_exts):
                continue
            items.append({
                "id": m.get("id", fid),
                "name": m.get("name"),
                "size": m.get("size"),
                "webViewLink": m.get("webViewLink"),
                "time": ts,
            })
        return {"items": items}
    except Exception as e:
        logger.exception("list_deleted failed")
        raise HTTPException(status_code=500, detail=str(e))


