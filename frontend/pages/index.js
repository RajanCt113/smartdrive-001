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
    revalidateOnReconnect: false
  });
  const [selected, setSelected] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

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

  const deleteSelected = useCallback(async () => {
    if (!selected.length) {
      alert("Select at least one file to delete");
      return;
    }

    const email = prompt("Enter your email to receive notification:");
    if (email === null) return; // User cancelled

    try {
      const res = await fetch(`${API_BASE_URL}/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_ids: selected,
          email: email || "",
        }),
      });

      const json = await res.json();
      alert(json.success 
        ? "Files deleted. Email notification will be sent." 
        : "Delete complete, but email could not be sent."
      );

      setSelected([]);
      await scan(); // Refresh the list after deletion
    } catch (error) {
      console.error("Delete failed:", error);
      alert("Failed to delete files. Please try again.");
    }
  }, [selected, scan]);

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
              No duplicate groups found. Click <strong>Scan Drive</strong> to analyze your files.
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div className="sd-controls">
            <button 
              className="sd-danger-btn" 
              onClick={deleteSelected}
              disabled={selected.length === 0 || isLoading}
            >
              Delete Selected {selected.length > 0 ? `(${selected.length})` : ''}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}