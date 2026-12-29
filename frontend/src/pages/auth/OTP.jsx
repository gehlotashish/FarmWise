import { useState, useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, ShieldCheck, RefreshCw, Store, CloudSun, Stethoscope } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import farmwiseHero from "../../assets/farmwise-hero.png";
import farmwiseLogo from "../../assets/farmwise-logo.svg";
import { updateUserData } from "../../utils/userData";
import { verifyOTP, requestOTP, verifyMobileOTP, requestMobileOTP } from "../../services/api";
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

  const authMethod = (() => {
    if (location.state?.authMethod === "mobile" || location.state?.mobile) return "mobile";
    if (location.state?.authMethod === "email" || location.state?.email) return "email";
    try {
      return sessionStorage.getItem("farmwise_otp_method") === "mobile" ? "mobile" : "email";
    } catch {
      return "email";
    }
  })();

  const target = (() => {
    if (authMethod === "mobile" && location.state?.mobile) return location.state.mobile;
    if (authMethod === "email" && location.state?.email) return location.state.email;
    try {
      return sessionStorage.getItem("farmwise_otp_target") || sessionStorage.getItem("farmwise_otp_email") || "";
    } catch {
      return "";
    }
  })();

  const devOtp = import.meta.env.DEV ? location.state?.devOtp : undefined;
  const defaultCooldown = authMethod === "mobile" ? 60 : 30;

  const [otp, setOtp] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState(() =>
    location.state?.uncertainDelivery
      ? "यदि आपके पास OTP आ गया है तो नीचे 6 अंकों का कोड दर्ज करें। डिलीवरी में कभी-कभी 1–2 मिनट लग सकते हैं।"
      : ""
  );
  const [currentDevOtp, setCurrentDevOtp] = useState(devOtp);
  const [cooldown, setCooldown] = useState(() => {
    const initial = Number(location.state?.cooldownSeconds);
    return Number.isFinite(initial) && initial >= 0 ? initial : defaultCooldown;
  });
  const isResendingRef = useRef(false);
  const isVerifyingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (target) {
      try {
        sessionStorage.setItem("farmwise_otp_method", authMethod);
        sessionStorage.setItem("farmwise_otp_target", target);
        if (authMethod === "email") {
          sessionStorage.setItem("farmwise_otp_email", target);
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [authMethod, target]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!target) {
      navigate("/login", { replace: true });
    }
  }, [target, navigate]);

  const handleResend = async () => {
    if (!target || cooldown > 0 || isResending || isResendingRef.current) return;
    isResendingRef.current = true;
    setIsResending(true);
    setError("");
    setStatusMessage("नया OTP भेजा जा रहा है...");
    try {
      const response = authMethod === "mobile"
        ? await requestMobileOTP(target)
        : await requestOTP(target);
      if (!isMountedRef.current) return;
      if (response.devOtp) {
        setCurrentDevOtp(response.devOtp);
      }
      setStatusMessage(
        authMethod === "mobile"
          ? "नया सत्यापन OTP आपके मोबाइल नंबर पर SMS द्वारा भेज दिया गया है।"
          : "नया सत्यापन OTP आपके ईमेल पर भेज दिया गया है।",
      );
      setCooldown(response.cooldownSeconds ?? defaultCooldown);
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err?.retryAfterSeconds) {
        setCooldown(Math.min(Math.max(1, err.retryAfterSeconds), 900));
      }
      setStatusMessage("");
      setError(err.message || "OTP दोबारा भेजने में समस्या आई।");
    } finally {
      isResendingRef.current = false;
      if (isMountedRef.current) {
        setIsResending(false);
      }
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
      const response = authMethod === "mobile"
        ? await verifyMobileOTP(target, otp)
        : await verifyOTP(target, otp);
      if (!isMountedRef.current) return;
      try {
        sessionStorage.removeItem("farmwise_otp_email");
        sessionStorage.removeItem("farmwise_otp_target");
        sessionStorage.removeItem("farmwise_otp_method");
      } catch {
        // ignore
      }
      updateUserData({
        email: response.profile?.email || (authMethod === "email" ? target : undefined),
        mobile: response.profile?.mobile || (authMethod === "mobile" ? target : undefined),
        farmerId: response.farmerId,
        profile: response.profile,
        hasExistingData: response.hasExistingData,
        isDemo: false,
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
          state: {
            email: response.profile?.email || (authMethod === "email" ? target : undefined),
            mobile: response.profile?.mobile || (authMethod === "mobile" ? target : undefined),
            from: location.state?.from,
          },
        });
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(formatOtpError(err.message));
    } finally {
      isVerifyingRef.current = false;
      if (isMountedRef.current) {
        setIsVerifying(false);
      }
    }
  };

  return (
    <div className="otp-page">
      <div className="otp-shell">
        <aside className="otp-visual-panel" aria-hidden="true">
          <img src={farmwiseHero} alt="" className="otp-visual-img" />
          <div className="otp-visual-overlay" />

          <div className="otp-visual-content">
            <div className="otp-brand">
              <div className="otp-logo">
                <img src={farmwiseLogo} alt="FarmWise" className="otp-logo-img" />
              </div>
              <div>
                <h1>FarmWise</h1>
                <p>Smart Farming for Better Harvest</p>
              </div>
            </div>

            <div className="otp-visual-bottom">
              <h2 className="otp-hero-headline">
                बेहतर योजना,<br />
                अधिक उत्पादन,<br />
                ज्यादा लाभ
              </h2>

              <div className="otp-feature-chips">
                <span>
                  <Store size={14} />
                  मंडी भाव
                </span>
                <span>
                  <CloudSun size={14} />
                  मौसम अलर्ट
                </span>
                <span>
                  <Stethoscope size={14} />
                  AI फसल डॉक्टर
                </span>
              </div>
            </div>
          </div>
        </aside>

        <form className="otp-card" onSubmit={handleVerify} noValidate>
          <div className="otp-form-top">
            <div className="otp-step-pill">
              <span>चरण 1 / 9 • {authMethod === "mobile" ? "मोबाइल OTP सत्यापन" : "ईमेल OTP सत्यापन"}</span>
              <strong>11%</strong>
            </div>
            <div className="otp-progress-track">
              <div className="otp-progress-fill" style={{ width: "11%" }} />
            </div>
          </div>

          <div className="otp-heading-row">
            <div className="otp-icon">
              <ShieldCheck size={22} />
            </div>
            <h2>{authMethod === "mobile" ? "मोबाइल नंबर सत्यापित करें 📱" : "ईमेल सत्यापित करें 🔐"}</h2>
          </div>

          <p className="otp-target-line">
            <strong>{target || (authMethod === "mobile" ? "आपका मोबाइल नंबर" : "आपका ईमेल")}</strong>{" "}
            पर भेजा गया 6 अंकों का OTP दर्ज करें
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
            <span>{isVerifying ? "सत्यापित हो रहा है..." : "सत्यापित करें और आगे बढ़ें"}</span>
            <ArrowRight size={18} />
          </button>

          <div className="otp-secondary-actions">
            {!isResending && (
              <button
                type="button"
                className="resend-otp"
                onClick={handleResend}
                disabled={cooldown > 0 || isVerifying}
              >
                <RefreshCw size={15} />
                {cooldown > 0 ? `दोबारा भेजें (${cooldown}s)` : "OTP दोबारा भेजें"}
              </button>
            )}

            <button
              type="button"
              className="change-number"
              onClick={() => {
                try {
                  sessionStorage.removeItem("farmwise_otp_email");
                  sessionStorage.removeItem("farmwise_otp_target");
                  sessionStorage.removeItem("farmwise_otp_method");
                } catch {
                  // ignore
                }
                navigate("/login");
              }}
              disabled={isVerifying || isResending}
            >
              <ArrowLeft size={15} />
              {authMethod === "mobile" ? "नंबर बदलें" : "ईमेल बदलें"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default OTP;
