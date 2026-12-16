import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getCurrentFarmerId, getFarmerById, getToken, isTokenExpired, refreshSessionToken } from "../services/api";
import { getUserData, updateUserData } from "../utils/userData";

const REDIRECT_KEY = "farmwise_redirect_after_login";

function ProtectedRoute({ children, mode = "dashboard" }) {
  const location = useLocation();
  const token = getToken();
  const tokenInvalid = !token || isTokenExpired();
  const farmerId = tokenInvalid ? null : getCurrentFarmerId();
  const cachedProfile = getUserData()?.profile || null;
  const cachedCompleted = cachedProfile?.profileCompleted === true;

  const [checking, setChecking] = useState(() => !tokenInvalid && Boolean(farmerId) && !cachedCompleted);
  const [profileCompleted, setProfileCompleted] = useState(() => cachedCompleted);
  const effectiveProfileCompleted = cachedCompleted || profileCompleted;
  const [verifyError, setVerifyError] = useState("");
  const [authRedirect, setAuthRedirect] = useState(false);

  const verifyProfile = useCallback(async () => {
    if (!farmerId || cachedCompleted) {
      setChecking(false);
      return;
    }

    setChecking(true);
    setVerifyError("");
    try {
      const res = await getFarmerById(farmerId);
      const farmer = res?.data;
      if (farmer) {
        updateUserData({ profile: farmer, farmerId });
        setProfileCompleted(Boolean(farmer.profileCompleted));
      }
    } catch (err) {
      if (err?.status === 401 || err?.status === 403 || err?.status === 404) {
        try {
          localStorage.removeItem("farmwise_token");
          localStorage.removeItem("farmwise_user");
        } catch {
          // Storage may be unavailable
        }
        setAuthRedirect(true);
      } else {
        setVerifyError(err?.message || "खाता सत्यापित करने में समस्या आई। कृपया पुनः प्रयास करें।");
      }
    } finally {
      setChecking(false);
    }
  }, [farmerId, cachedCompleted]);

  useEffect(() => {
    if (!tokenInvalid) return;
    try {
      localStorage.removeItem("farmwise_token");
      localStorage.removeItem("farmwise_user");
      localStorage.setItem(REDIRECT_KEY, location.pathname);
    } catch {
      // Storage may be unavailable
    }
  }, [tokenInvalid, location.pathname]);

  useEffect(() => {
    const handleSessionExpired = () => {
      try {
        localStorage.setItem(REDIRECT_KEY, location.pathname);
      } catch {
        // Storage may be unavailable
      }
      setAuthRedirect(true);
    };
    window.addEventListener("farmwise:session-expired", handleSessionExpired);
    return () => window.removeEventListener("farmwise:session-expired", handleSessionExpired);
  }, [location.pathname]);

  useEffect(() => {
    if (tokenInvalid || !farmerId) return;
    refreshSessionToken().then((refreshed) => {
      if (refreshed?.profile) {
        updateUserData({ profile: refreshed.profile, farmerId: refreshed.farmerId || farmerId });
      }
    });
  }, [tokenInvalid, farmerId]);

  useEffect(() => {
    if (tokenInvalid || !farmerId || cachedCompleted) {
      return;
    }

    const timer = setTimeout(() => {
      verifyProfile();
    }, 0);
    return () => clearTimeout(timer);
  }, [tokenInvalid, farmerId, cachedCompleted, verifyProfile]);

  if (tokenInvalid || authRedirect) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (checking) {
    return (
      <div className="page-loading" role="status" aria-live="polite">
        <div className="page-loading-mark">🌱</div>
        <p>खाता सत्यापित हो रहा है...</p>
      </div>
    );
  }

  if (verifyError) {
    return (
      <div className="page-loading" role="alert">
        <div className="page-loading-mark">⚠️</div>
        <p>{verifyError}</p>
        <button type="button" onClick={verifyProfile}>
          पुनः प्रयास करें
        </button>
      </div>
    );
  }

  if (mode === "dashboard" && !effectiveProfileCompleted) {
    return <Navigate to="/profile" replace state={{ from: location }} />;
  }

  if (mode === "onboarding" && effectiveProfileCompleted) {
    return <Navigate to="/" replace />;
  }

  return children;
}

export default ProtectedRoute;
