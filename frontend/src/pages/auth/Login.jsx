import { useEffect, useRef, useState } from "react";
import { Leaf, Mail, ArrowRight, ShieldCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { requestOTP, warmupBackend } from "../../services/api";
import "./Login.css";

function formatOtpRequestError(err) {
  const code = err?.code || "";
  const raw = String(err?.message || "");
  if (code === "OTP_COOLDOWN") {
    return err?.retryAfterSeconds
      ? `OTP कुछ ही देर पहले भेजा जा चुका है। नया OTP मंगाने के लिए ${err.retryAfterSeconds} सेकंड प्रतीक्षा करें या नीचे से OTP दर्ज करें।`
      : "OTP कुछ ही देर पहले भेजा जा चुका है। कृपया अपना ईमेल जांचें।";
  }
  if (code === "OTP_RATE_LIMIT" || code === "IP_RATE_LIMIT" || err?.status === 429) {
    return err?.retryAfterSeconds
      ? `बहुत अधिक OTP अनुरोध हो गए हैं। कृपया ${err.retryAfterSeconds} सेकंड बाद पुनः प्रयास करें।`
      : "बहुत अधिक OTP अनुरोध हो गए हैं। कृपया कुछ मिनट बाद पुनः प्रयास करें।";
  }
  if (code === "EMAIL_TIMEOUT" || err?.isTimeout) {
    return "ईमेल भेजने में अपेक्षा से अधिक समय लग रहा है (मोबाइल नेटवर्क या सर्वर स्टार्ट होने के कारण)। यदि आपके ईमेल पर OTP आ गया है तो नीचे क्लिक करके सीधे OTP दर्ज करें।";
  }
  if (err?.isNetworkError) {
    return "नेटवर्क या सर्वर कनेक्शन धीमा है। यदि आपका OTP ईमेल प्राप्त हो गया है तो आप सीधे सत्यापन पेज पर जा सकते हैं, या पुनः प्रयास करें।";
  }
  if (/failed to send otp/i.test(raw)) {
    return "OTP ईमेल भेजने में अस्थायी समस्या आई। कृपया कुछ सेकंड बाद पुनः प्रयास करें।";
  }
  return raw || "OTP भेजने में समस्या आई। कृपया पुनः प्रयास करें।";
}

function Login() {
  const [email, setEmail] = useState(() => {
    try {
      return sessionStorage.getItem("farmwise_otp_email") || "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState("");
  const [canProceedExistingOtp, setCanProceedExistingOtp] = useState(false);
  const [slowNotice, setSlowNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();

  const redirectTo = location.state?.from || localStorage.getItem("farmwise_redirect_after_login");

  useEffect(() => {
    warmupBackend();
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setSlowNotice("सर्वर सक्रिय हो रहा है और OTP ईमेल भेजा जा रहा है, कृपया प्रतीक्षा करें...");
    }, 6000);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const goToOtpPage = (targetEmail, devOtp, cooldownSecs = 30, uncertainDelivery = false) => {
    try {
      sessionStorage.setItem("farmwise_otp_email", targetEmail);
    } catch {
      // ignore storage errors
    }
    navigate("/otp", {
      state: {
        email: targetEmail,
        devOtp,
        from: redirectTo,
        cooldownSeconds: cooldownSecs,
        uncertainDelivery,
      },
    });
  };

  const handleContinue = async (e) => {
    if (e) e.preventDefault();
    if (isSubmittingRef.current || loading || cooldown > 0) return;

    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("कृपया सही ईमेल एड्रेस दर्ज करें।");
      return;
    }

    isSubmittingRef.current = true;
    setError("");
    setSlowNotice("");
    setCanProceedExistingOtp(false);
    setLoading(true);
    try {
      const response = await requestOTP(trimmed);
      goToOtpPage(trimmed, response.devOtp, response.cooldownSeconds ?? 30);
    } catch (err) {
      if (err?.retryAfterSeconds) {
        setCooldown(Math.min(Math.max(1, err.retryAfterSeconds), 900));
      }
      if (err?.otpPending || err?.code === "OTP_COOLDOWN" || err?.isTimeout || err?.isNetworkError) {
        setCanProceedExistingOtp(true);
      }
      setError(formatOtpRequestError(err));
    } finally {
      isSubmittingRef.current = false;
      setSlowNotice("");
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-container">
        <div className="login-brand">
          <div className="login-logo">
            <Leaf size={28} />
          </div>
          <div>
            <h1>FarmWise</h1>
            <p>Smart Farming for Better Harvest</p>
          </div>
        </div>

        <form className="login-card" onSubmit={handleContinue} noValidate>
          <div className="login-step-pill">
            <span>चरण 1 / 9 • ईमेल सत्यापन</span>
            <strong>11%</strong>
          </div>
          <div className="login-progress-track">
            <div className="login-progress-fill" style={{ width: "11%" }} />
          </div>

          <div className="login-icon">
            <Mail size={26} />
          </div>

          <h2>FarmWise में आपका स्वागत है 👋</h2>
          <p className="login-description">
            अपने ईमेल एड्रेस से साइन-इन या रजिस्टर करें। सत्यापन के लिए 6 अंकों का OTP भेजा जाएगा।
          </p>

          <label htmlFor="email">ईमेल एड्रेस</label>
          <div className="email-input">
            <span>@</span>
            <input
              id="email"
              type="email"
              placeholder="farmer@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
                if (canProceedExistingOtp) setCanProceedExistingOtp(false);
              }}
              disabled={loading}
              autoComplete="email"
            />
          </div>

          {loading && slowNotice && !error && (
            <p className="login-note" role="status" style={{ marginTop: "8px", marginBottom: "4px" }}>
              {slowNotice}
            </p>
          )}

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          {canProceedExistingOtp && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase()) && (
            <button
              type="button"
              onClick={() => goToOtpPage(email.trim().toLowerCase(), undefined, cooldown > 0 ? cooldown : 30, true)}
              style={{
                marginTop: "10px",
                width: "100%",
                padding: "10px 14px",
                borderRadius: "10px",
                border: "1px solid var(--primary-green, #237A45)",
                background: "var(--light-green, #EAF5EC)",
                color: "var(--dark-green, #174D32)",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              पहले से प्राप्त OTP दर्ज करें →
            </button>
          )}

          <button type="submit" className="login-button" disabled={loading || cooldown > 0}>
            {loading
              ? "OTP भेजा जा रहा है..."
              : cooldown > 0
                ? `${cooldown}s प्रतीक्षा करें`
                : "OTP से आगे बढ़ें"}
            <ArrowRight size={18} />
          </button>

          <p className="login-note">
            <ShieldCheck size={15} />
            आपका ईमेल और खेत का डेटा पूरी तरह सुरक्षित रहता है।
          </p>
        </form>

        <p className="login-footer">FarmWise • स्मार्ट कृषि प्रबंधन प्लेटफ़ॉर्म</p>
      </div>
    </div>
  );
}

export default Login;
