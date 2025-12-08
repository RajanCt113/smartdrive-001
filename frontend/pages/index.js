import { useState, useCallback, useEffect } from "react";
import useSWR from "swr";
import { useRouter } from "next/router";
import DuplicateList from "../components/DuplicateList";

const API_BASE_URL = "http://localhost:8000";
const fetcher = (url) => fetch(url).then((r) => r.json());

export default function Home() {
  const router = useRouter();
  const { data, mutate } = useSWR("/api/scan", fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });
  const [selected, setSelected] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState(0);
  const [deleteJobId, setDeleteJobId] = useState(null);

  // Memoize functions to prevent unnecessary re-renders
  const scan = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/scan`);
      const json = await res.json();
      mutate(json, false);
    } catch (error) {
      console.error("Scan failed:", error);
      alert("Failed to scan drive. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [mutate]);

  const deleteSelected = useCallback(() => {
    if (!selected.length) {
      alert("Select at least one file to delete");
      return;
    }
    setShowConfirm(true);
  }, [selected]);

  const handleConfirmDelete = useCallback(async () => {
    if (isDeleting) return;
    setIsDeleting(true);

    setShowConfirm(false);

    try {
      const res = await fetch(`${API_BASE_URL}/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_ids: selected,
          email: user?.email || "",
        }),
      });

      let json = {};
      try {
        json = await res.json();
      } catch (e) {
        json = {};
      }

      if (!res.ok || !json.job_id) {
        alert(
          json.detail ||
            json.message ||
            "Failed to start deletion. Please try again."
        );
        setIsDeleting(false);
        return;
      }
      setDeleteProgress(0);
      setDeleteJobId(json.job_id);
    } catch (error) {
      console.error("Delete failed:", error);
      alert("Failed to delete files. Please try again.");
      setIsDeleting(false);
    }
  }, [selected, user, isDeleting]);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API_BASE_URL}/logout`, { method: "POST" });
      setSelected([]);
      setUser(null);
      mutate(null, false);
      router.push("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  }, [router, mutate]);

  // Initial auth check + data load
  useEffect(() => {
    const checkAuthAndScan = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/status`);
        const json = await res.json();
        if (!json.authenticated) {
          router.push("/login");
          return;
        }
        setUser(json.user);
        await scan();
      } catch (error) {
        console.error("Auth status check failed:", error);
        router.push("/login");
      } finally {
        setAuthChecking(false);
      }
    };

    checkAuthAndScan();
  }, [router, scan]);

  useEffect(() => {
    if (!deleteJobId) return;

    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`${API_BASE_URL}/delete/status/${deleteJobId}`);
        if (!res.ok) {
          throw new Error("Failed to fetch delete status");
        }
        const json = await res.json();
        if (cancelled) return;

        const total = json.progress && typeof json.progress.total === "number" ? json.progress.total : 0;
        const processed = json.progress && typeof json.progress.processed === "number" ? json.progress.processed : 0;
        const percent = total ? Math.round((processed / total) * 100) : 0;
        setDeleteProgress(percent);

        if (percent >= 100 && json.status !== "error" && json.status !== "completed") {
          setDeleteJobId(null);
          setIsDeleting(false);
          setSelected([]);
          await scan();
          alert("Files deleted. Finalizing background tasks in the background.");
          return;
        }

        if (json.status === "completed" || json.status === "error") {
          setDeleteJobId(null);
          setIsDeleting(false);
          if (json.status === "completed") {
            setSelected([]);
            await scan();
            alert(
              json.success
                ? "Files deleted and notification email will be sent."
                : "Files deleted, but email notification could not be sent."
            );
          } else {
            alert(json.error || "Failed to delete files. Please try again.");
          }
        }
      } catch (error) {
        if (!cancelled) {
          setDeleteJobId(null);
          setIsDeleting(false);
          alert("Failed to get deletion progress. Please try again.");
        }
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(poll, 1000);
    poll();

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [deleteJobId, scan]);

  if (authChecking) {
    return (
      <div className="sd-root">
        <div className="sd-card">
          <div className="sd-loading">Checking authentication...</div>
        </div>
      </div>
    );
  }

  const groups = data?.duplicate_groups ? Object.values(data.duplicate_groups) : [];

  return (
    <div className="sd-root">
      <div className="sd-card">
        <div className="sd-header">
          <div>
            <h1 className="sd-title">SmartDrive Duplicate Cleaner</h1>
            <p className="sd-subtitle">
              Scan your Google Drive for exact duplicate files and clean them safely.
            </p>
            {user && (
              <p className="sd-subtitle">
                Logged in as <strong>{user.name || user.email}</strong>
              </p>
            )}
          </div>
          <div className="sd-actions">
            <button
              className="sd-primary-btn"
              onClick={scan}
              disabled={isLoading}
            >
              {isLoading ? "Scanning..." : "Scan Drive"}
            </button>
            <a className="sd-primary-btn" href="/deleted">Deleted Items</a>
            <button className="sd-primary-btn" onClick={logout}>
              Logout / Switch Account
            </button>
          </div>
        </div>

        <div className="sd-groups">
          {isLoading ? (
            <div className="sd-loading">Scanning your drive for duplicates...</div>
          ) : groups.length ? (
            <DuplicateList
              groups={groups}
              selected={selected}
              setSelected={setSelected}
            />
          ) : (
            <div className="sd-empty-state">
              No duplicate groups found. Click <strong>Scan Drive</strong> to analyze
              your files.
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div className="sd-controls">
            <button
              className="sd-danger-btn"
              onClick={deleteSelected}
              disabled={selected.length === 0 || isLoading || isDeleting}
            >
              Delete Selected {selected.length > 0 ? `(${selected.length})` : ""}
            </button>
          </div>
        )}
      </div>

      {showConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "#0b1020",
              borderRadius: "16px",
              padding: "32px 40px",
              maxWidth: "420px",
              width: "90%",
              boxShadow: "0 18px 45px rgba(0,0,0,0.55)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                border: "2px solid #ff6b6b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
                color: "#ff6b6b",
                fontSize: 28,
                fontWeight: 700,
              }}
            >
              !
            </div>
            <h2 style={{ color: "#ffffff", fontSize: 24, marginBottom: 8 }}>
              Delete selected files?
            </h2>
            <p style={{ color: "#b0b8d8", fontSize: 14, marginBottom: 24 }}>
              These files will be moved to your Google Drive Trash. You can still
              restore them from Trash later if needed.
            </p>
            <div
              style={{
                display: "flex",
                gap: 12,
                justifyContent: "center",
                marginTop: 8,
              }}
            >
              <button
                className="sd-danger-btn"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting..." : "Continue"}
              </button>
              <button
                className="sd-primary-btn"
                onClick={() => setShowConfirm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {isDeleting && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "#0b1020",
              borderRadius: "16px",
              padding: "32px 40px",
              maxWidth: "420px",
              width: "90%",
              boxShadow: "0 18px 45px rgba(0,0,0,0.55)",
              textAlign: "center",
            }}
          >
            <h2 style={{ color: "#ffffff", fontSize: 24, marginBottom: 12 }}>
              Deleting files...
            </h2>
            <p style={{ color: "#b0b8d8", fontSize: 14, marginBottom: 16 }}>
              {deleteProgress}% completed
            </p>
            <div
              style={{
                width: "100%",
                height: 10,
                borderRadius: 9999,
                background: "#1f2937",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${deleteProgress}%`,
                  background: "linear-gradient(90deg,#4f46e5,#6366f1)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




