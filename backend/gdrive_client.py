from googleapiclient.discovery import build
from auth import get_credentials


def get_drive_service():
    creds = get_credentials()
    return build("drive", "v3", credentials=creds)


def list_files(service, page_size=200):
    results = []
    page_token = None
    while True:
        resp = (
            service.files()
            .list(
                q="trashed = false",
                pageSize=page_size,
                fields="nextPageToken, files(id,name,size,md5Checksum,mimeType)",
                pageToken=page_token,
            )
            .execute()
        )
        files = resp.get("files", [])
        results.extend(files)
        page_token = resp.get("nextPageToken")
        if not page_token:
            break
    return results


def group_duplicates(files):
    groups = {}
    for f in files:
        key = f.get("md5Checksum") or (f.get("size") and f.get("name"))
        if not key:
            continue
        groups.setdefault(key, []).append(f)
    return {k: v for k, v in groups.items() if len(v) > 1}


def trash_files(service, file_ids, progress_callback=None):
    deleted = []
    failed = []
    total = len(file_ids)
    for index, fid in enumerate(file_ids, start=1):
        try:
            service.files().update(fileId=fid, body={"trashed": True}).execute()
            deleted.append(fid)
        except Exception as e:
            failed.append({"id": fid, "error": str(e)})
        if progress_callback:
            try:
                progress_callback(index, total, deleted, failed)
            except Exception:
                pass
    return deleted, failed


def get_files_metadata(service, file_ids):
    details = []
    for fid in file_ids:
        try:
            f = (
                service.files()
                .get(fileId=fid, fields="id,name,size,webViewLink,mimeType")
                .execute()
            )
            details.append(f)
        except Exception:
            continue
    return details

