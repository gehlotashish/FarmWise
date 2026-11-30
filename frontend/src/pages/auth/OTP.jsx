import { useState, useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, Leaf, ShieldCheck, RefreshCw } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { updateUserData } from "../../utils/userData";
import { verifyOTP, requestOTP } from "../../services/api";
import "./OTP.css";

function formatOtpError(msg = "") {
  const lower = String(msg).toLowerCase();
  if (lower.includes("expired")) {
    return "OTP की समय-सीमा समाप्त हो गई है। कृपया 'OTP दोबारा भेजें' पर क्लिक करें।";
  }
  if (lower.includes("maximum") || lower.includes("too many")) {
    return "गलत OTP के अधिकतम प्रयास पूरे हो चुके हैं। कृपया नया OTP मंगाएं।";
  }
  if (lower.includes("invalid otp")) {
    return "दर्ज किया गया OTP गलत है। कृपया सही 6 अंकों का कोड जांचकर दर्ज करें।";
  }
  return msg || "OTP सत्यापित नहीं हो सका। कृपया पुनः प्रयास करें।";
}

function OTP() {
  const navigate = useNavigate();
  const location = useLocation();

  const email = (() => {
    if (location.state?.email) return location.state.email;
    try {
      return sessionStorage.getItem("farmwise_otp_email") || "";
    } catch {
      return "";
    }
  })();
  const devOtp = import.meta.env.DEV ? location.state?.devOtp : undefined;

  const [otp, setOtp] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState(() =>
    location.state?.uncertainDelivery
      ? "यदि आपके ईमेल पर OTP आ गया है तो नीचे 6 अंकों का कोड दर्ज करें। ईमेल आने में कभी-कभी 1–2 मिनट लग सकते हैं।"
      : ""
  );
  const [currentDevOtp, setCurrentDevOtp] = useState(devOtp);
  const [cooldown, setCooldown] = useState(() => {
    const initial = Number(location.state?.cooldownSeconds);
    return Number.isFinite(initial) && initial >= 0 ? initial : 30;
  });
  const isResendingRef = useRef(false);
  const isVerifyingRef = useRef(false);

  useEffect(() => {
    if (email) {
      try {
        sessionStorage.setItem("farmwise_otp_email", email);
      } catch {
        // ignore storage errors
      }
    }
  }, [email]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!email) {
      navigate("/login", { replace: true });
    }
  }, [email, navigate]);

  const handleResend = async () => {
    if (!email || cooldown > 0 || isResending || isResendingRef.current) return;
    isResendingRef.current = true;
    setIsResending(true);
    setError("");
    setStatusMessage("");
    try {
      const response = await requestOTP(email);
      if (response.devOtp) {
        setCurrentDevOtp(response.devOtp);
      }
      setStatusMessage("नया सत्यापन OTP आपके ईमेल पर भेज दिया गया है।");
      setCooldown(response.cooldownSeconds ?? 30);
    } catch (err) {
      if (err?.retryAfterSeconds) {
        setCooldown(Math.min(Math.max(1, err.retryAfterSeconds), 900));
      }
      setError(err.message || "OTP दोबारा भेजने में समस्या आई।");
    } finally {
      isResendingRef.current = false;
      setIsResending(false);
    }
  };

  const handleVerify = async (e) => {
    if (e) e.preventDefault();
    if (isVerifying || isVerifyingRef.current) return;
    if (otp.length !== 6) {
      setError("कृपया 6 अंकों का OTP दर्ज करें।");
      return;
    }

    isVerifyingRef.current = true;
    setError("");
    setStatusMessage("");
    setIsVerifying(true);
    try {
      const response = await verifyOTP(email, otp);
      try {
        sessionStorage.removeItem("farmwise_otp_email");
      } catch {
        // ignore
      }
      updateUserData({
        email,
        farmerId: response.farmerId,
        profile: response.profile,
        hasExistingData: response.hasExistingData,
      });

      if (response.profile?.profileCompleted) {
        const redirectTarget = location.state?.from?.pathname || location.state?.from || "/";
        const safeTarget =
          typeof redirectTarget === "string" &&
          redirectTarget.startsWith("/") &&
          !["/login", "/otp", "/profile", "/onboarding"].some((p) => redirectTarget.startsWith(p))
            ? redirectTarget
            : "/";
        try {
          localStorage.removeItem("farmwise_redirect_after_login");
        } catch {
          // ignore
        }
        navigate(safeTarget, { replace: true });
      } else {
        navigate("/profile", {
          replace: true,
          state: { email, from: location.state?.from },
        });
      }
    } catch (err) {
      setError(formatOtpError(err.message));
    } finally {
      isVerifyingRef.current = false;
      setIsVerifying(false);
    }
  };

  return (
    <div className="otp-page">
      <div className="otp-container">
        <div className="otp-brand">
          <div className="otp-logo">
            <Leaf size={28} />
          </div>
          <div>
            <h1>FarmWise</h1>
            <p>Smart Farming for Better Harvest</p>
          </div>
        </div>

        <form className="otp-card" onSubmit={handleVerify} noValidate>
          <div className="otp-step-pill">
            <span>चरण 1 / 9 • ईमेल OTP सत्यापन</span>
            <strong>11%</strong>
          </div>
          <div className="otp-progress-track">
            <div className="otp-progress-fill" style={{ width: "11%" }} />
          </div>

          <div className="otp-icon">
            <ShieldCheck size={28} />
          </div>

          <h2>अपना ईमेल सत्यापित करें 🔐</h2>
          <p className="otp-description">
            <strong>{email || "आपका ईमेल"}</strong> पर भेजा गया 6 अंकों का सत्यापन OTP दर्ज करें (5 मिनट के लिए मान्य)।
          </p>

          <label htmlFor="otp">6 अंकों का OTP कोड</label>

          {import.meta.env.DEV && currentDevOtp && (
            <p className="dev-otp" role="status">
              Development OTP: <strong>{currentDevOtp}</strong>
            </p>
          )}

          <input
            id="otp"
            className="otp-input"
            type="tel"
            inputMode="numeric"
            maxLength="6"
            placeholder="••••••"
            value={otp}
            disabled={isVerifying}
            onChange={(e) => {
              setOtp(e.target.value.replace(/\D/g, ""));
              if (error) setError("");
            }}
          />

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          {statusMessage && (
            <p className="auth-status" role="status">
              {statusMessage}
            </p>
          )}

          <button type="submit" className="verify-button" disabled={isVerifying}>
            {isVerifying ? "सत्यापित हो रहा है..." : "सत्यापित करें और आगे बढ़ें"}
            <ArrowRight size={18} />
          </button>

          <div className="otp-secondary-actions">
            <button
              type="button"
              className="resend-otp"
              onClick={handleResend}
              disabled={isResending || cooldown > 0 || isVerifying}
            >
              <RefreshCw size={15} />
              {isResending
                ? "भेजा जा रहा है..."
                : cooldown > 0
                  ? `दोबारा भेजें (${cooldown}s)`
                  : "OTP दोबारा भेजें"}
            </button>

            <button
              type="button"
              className="change-number"
              onClick={() => {
                try {
                  sessionStorage.removeItem("farmwise_otp_email");
                } catch {
                  // ignore
                }
                navigate("/login");
              }}
              disabled={isVerifying}
            >
              <ArrowLeft size={15} />
              ईमेल बदलें
            </button>
          </div>
        </form>

        <p className="otp-footer">🔒 सत्यापन के बाद आपका खाता अपने-आप ऑनबोर्डिंग पर आगे बढ़ेगा।</p>
      </div>
    </div>
  );
}

export default OTP;
