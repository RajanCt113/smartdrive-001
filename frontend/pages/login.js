import { useEffect, useState } from "react";
import { useRouter } from "next/router";

const API_BASE_URL = "http://localhost:8000";

export default function Login() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/status`);
        const json = await res.json();
        if (json.authenticated) {
          router.replace("/");
          return;
        }
      } catch (error) {
        console.error("Auth status check failed:", error);
      } finally {
        setChecking(false);
      }
    };

    checkAuth();
  }, [router]);

  const handleGoogleLogin = () => {
    window.location.href = `${API_BASE_URL}/auth/start`;
  };

  return (
    <div className="sd-root">
      <div className="sd-card">
        <div className="sd-header">
          <div>
            <h1 className="sd-title">SmartDrive Duplicate Cleaner</h1>
            <p className="sd-subtitle">
              Sign in with your Google account to start cleaning duplicate files in your Drive.
            </p>
          </div>
        </div>
        <div className="sd-actions" style={{ justifyContent: "center" }}>
          <button
            className="sd-primary-btn"
            onClick={handleGoogleLogin}
            disabled={checking}
          >
            {checking ? "Checking session..." : "Continue with Google"}
          </button>
        </div>
      </div>
    </div>
  );
}
