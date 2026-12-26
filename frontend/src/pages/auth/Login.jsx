import { useEffect, useRef, useState } from "react";
import { Leaf, Mail, Phone, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  demoLogin,
  getCurrentFarmerId,
  getToken,
  isTokenExpired,
  requestOTP,
  requestMobileOTP,
  warmupBackend,
} from "../../services/api";
import { updateUserData } from "../../utils/userData";
import "./Login.css";

function formatOtpRequestError(err, authMethod = "email") {
  const code = err?.code || "";
  const raw = String(err?.message || "");
  if (code === "OTP_COOLDOWN") {
    return err?.retryAfterSeconds
      ? `OTP कुछ ही देर पहले भेजा जा चुका है। नया OTP मंगाने के लिए ${err.retryAfterSeconds} सेकंड प्रतीक्षा करें या नीचे से OTP दर्ज करें।`
      : "OTP कुछ ही देर पहले भेजा जा चुका है। कृपया अपना OTP जांचें।";
  }
  if (code === "OTP_RATE_LIMIT" || code === "IP_RATE_LIMIT" || code === "SMS_RATE_LIMIT" || err?.status === 429) {
    return err?.retryAfterSeconds
      ? `बहुत अधिक OTP अनुरोध हो गए हैं। कृपया ${err.retryAfterSeconds} सेकंड बाद पुनः प्रयास करें।`
      : "बहुत अधिक OTP अनुरोध हो गए हैं। कृपया कुछ मिनट बाद पुनः प्रयास करें।";
  }
  if (code === "SMS_GATEWAY_UNAVAILABLE" || code === "SMS_NOT_CONFIGURED" || code === "SMS_DISABLED") {
    return raw || "SMS गेटवे फ़ोन अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद प्रयास करें या ईमेल से लॉगिन करें।";
  }
  if (code === "SMS_TIMEOUT" || code === "EMAIL_TIMEOUT" || err?.isTimeout) {
    return authMethod === "mobile"
      ? "SMS गेटवे से जवाब मिलने में समय लग रहा है। कृपया कुछ देर बाद पुनः प्रयास करें।"
      : "ईमेल भेजने में अपेक्षा से अधिक समय लग रहा है (मोबाइल नेटवर्क या सर्वर स्टार्ट होने के कारण)। यदि आपके ईमेल पर OTP आ गया है तो नीचे क्लिक करके सीधे OTP दर्ज करें।";
  }
  if (err?.isNetworkError) {
    return authMethod === "mobile"
      ? "सर्वर से संपर्क नहीं हो सका। यदि आपके मोबाइल पर OTP SMS आ गया है तो सीधे सत्यापन पेज पर जाएं, या पुनः प्रयास करें।"
      : "नेटवर्क या सर्वर कनेक्शन धीमा है। यदि आपका OTP ईमेल प्राप्त हो गया है तो आप सीधे सत्यापन पेज पर जा सकते हैं, या पुनः प्रयास करें।";
  }
  if (/failed to send otp/i.test(raw)) {
    return "OTP भेजने में अस्थायी समस्या आई। कृपया कुछ सेकंड बाद पुनः प्रयास करें।";
  }
  return raw || "OTP भेजने में समस्या आई। कृपया पुनः प्रयास करें।";
}

function Login() {
  const [authMethod, setAuthMethod] = useState(() => {
    try {
      return sessionStorage.getItem("farmwise_otp_method") === "mobile" ? "mobile" : "email";
    } catch {
      return "email";
    }
  });
  const [email, setEmail] = useState(() => {
    try {
      return sessionStorage.getItem("farmwise_otp_email") || "";
    } catch {
      return "";
    }
  });
  const [mobile, setMobile] = useState(() => {
    try {
      const savedTarget = sessionStorage.getItem("farmwise_otp_target") || "";
      const savedMethod = sessionStorage.getItem("farmwise_otp_method");
      if (savedMethod === "mobile" && /^\+91\d{10}$/.test(savedTarget)) {
        return savedTarget.slice(3);
      }
      return "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState("");
  const [canProceedExistingOtp, setCanProceedExistingOtp] = useState(false);
  const [slowNotice, setSlowNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);
  const navigate = useNavigate();
  const location = useLocation();

  const redirectTo = location.state?.from || localStorage.getItem("farmwise_redirect_after_login");

  useEffect(() => {
    if (getToken() && !isTokenExpired() && getCurrentFarmerId()) {
      const targetPath =
        typeof redirectTo === "string"
          ? redirectTo
          : redirectTo?.pathname;
      const safeTarget =
        typeof targetPath === "string" &&
        targetPath.startsWith("/") &&
        !["/login", "/otp"].some((p) => targetPath.startsWith(p))
          ? targetPath
          : "/";
      navigate(safeTarget, { replace: true });
      return undefined;
    }
    isMountedRef.current = true;
    warmupBackend();
    return () => {
      isMountedRef.current = false;
    };
  }, [navigate, redirectTo]);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      if (isMountedRef.current) {
        setSlowNotice("OTP भेजा जा रहा है — सर्वर या गेटवे से जुड़ने में थोड़ा समय लग सकता है, कृपया प्रतीक्षा करें...");
      }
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

  const goToOtpPage = (method, targetValue, devOtp, cooldownSecs, uncertainDelivery = false) => {
    try {
      sessionStorage.setItem("farmwise_otp_method", method);
      sessionStorage.setItem("farmwise_otp_target", targetValue);
      if (method === "email") {
        sessionStorage.setItem("farmwise_otp_email", targetValue);
      }
    } catch {
      // ignore storage errors
    }
    navigate("/otp", {
      state: {
        authMethod: method,
        email: method === "email" ? targetValue : undefined,
        mobile: method === "mobile" ? targetValue : undefined,
        devOtp,
        from: redirectTo,
        cooldownSeconds: cooldownSecs ?? (method === "mobile" ? 60 : 30),
        uncertainDelivery,
      },
    });
  };

  const handleMethodChange = (nextMethod) => {
    if (loading || isSubmittingRef.current || nextMethod === authMethod) return;
    setAuthMethod(nextMethod);
    setError("");
    setSlowNotice("");
    setCanProceedExistingOtp(false);
  };

  const handleContinue = async (e) => {
    if (e) e.preventDefault();
    if (isSubmittingRef.current || loading || cooldown > 0) return;

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile.replace(/\D/g, "");

    if (authMethod === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError("कृपया सही ईमेल एड्रेस दर्ज करें।");
        return;
      }
    } else if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError("कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।");
      return;
    }

    const targetValue = authMethod === "mobile" ? `+91${cleanMobile}` : cleanEmail;

    isSubmittingRef.current = true;
    setError("");
    setSlowNotice("");
    setCanProceedExistingOtp(false);
    setLoading(true);
    try {
      const response = authMethod === "mobile"
        ? await requestMobileOTP(targetValue)
        : await requestOTP(cleanEmail);
      if (!isMountedRef.current) return;
      goToOtpPage(
        authMethod,
        targetValue,
        response.devOtp,
        response.cooldownSeconds ?? (authMethod === "mobile" ? 60 : 30),
      );
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err?.retryAfterSeconds) {
        setCooldown(Math.min(Math.max(1, err.retryAfterSeconds), 900));
      }
      if (err?.otpPending || err?.code === "OTP_COOLDOWN" || err?.isTimeout || err?.isNetworkError) {
        setCanProceedExistingOtp(true);
      }
      setError(formatOtpRequestError(err, authMethod));
    } finally {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        setSlowNotice("");
        setLoading(false);
      }
    }
  };

  const handleDemoLogin = async () => {
    if (loading || demoLoading || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setError("");
    setSlowNotice("");
    setCanProceedExistingOtp(false);
    setDemoLoading(true);
    try {
      const response = await demoLogin();
      if (!isMountedRef.current) return;
      updateUserData({
        email: response.profile?.email || "demo@farmwise.in",
        farmerId: response.farmerId,
        profile: response.profile,
        hasExistingData: true,
        isDemo: true,
      });
      const targetPath = typeof redirectTo === "string" ? redirectTo : redirectTo?.pathname;
      const safeTarget =
        typeof targetPath === "string" &&
        targetPath.startsWith("/") &&
        !["/login", "/otp", "/profile", "/onboarding"].some((p) => targetPath.startsWith(p))
          ? targetPath
          : "/";
      try {
        localStorage.removeItem("farmwise_redirect_after_login");
      } catch {
        // ignore storage errors
      }
      navigate(safeTarget, { replace: true });
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(err?.message || "Demo खाता खोलने में समस्या आई। कृपया पुनः प्रयास करें।");
    } finally {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        setDemoLoading(false);
      }
    }
  };

  const hasValidCurrentTarget = authMethod === "email"
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase())
    : /^[6-9]\d{9}$/.test(mobile.replace(/\D/g, ""));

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
            <span>चरण 1 / 9 • {authMethod === "mobile" ? "मोबाइल सत्यापन" : "ईमेल सत्यापन"}</span>
            <strong>11%</strong>
          </div>
          <div className="login-progress-track">
            <div className="login-progress-fill" style={{ width: "11%" }} />
          </div>

          <div className="auth-method-tabs" role="tablist" aria-label="लॉगिन विकल्प">
            <button
              type="button"
              role="tab"
              aria-selected={authMethod === "email"}
              className={`auth-method-tab ${authMethod === "email" ? "active" : ""}`}
              onClick={() => handleMethodChange("email")}
              disabled={loading}
            >
              <Mail size={15} />
              ईमेल से जारी रखें
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMethod === "mobile"}
              className={`auth-method-tab ${authMethod === "mobile" ? "active" : ""}`}
              onClick={() => handleMethodChange("mobile")}
              disabled={loading}
            >
              <Phone size={15} />
              मोबाइल से जारी रखें
            </button>
          </div>

          <div className="login-icon">
            {authMethod === "mobile" ? <Phone size={26} /> : <Mail size={26} />}
          </div>

          <h2>FarmWise में आपका स्वागत है 👋</h2>
          <p className="login-description">
            {authMethod === "mobile"
              ? "अपने मोबाइल नंबर (+91) से साइन-इन या रजिस्टर करें। सत्यापन के लिए SMS द्वारा 6 अंकों का OTP भेजा जाएगा।"
              : "अपने ईमेल एड्रेस से साइन-इन या रजिस्टर करें। सत्यापन के लिए 6 अंकों का OTP भेजा जाएगा।"}
          </p>

          {authMethod === "email" ? (
            <>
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
            </>
          ) : (
            <>
              <label htmlFor="mobile">मोबाइल नंबर (+91)</label>
              <div className="email-input">
                <span>+91</span>
                <input
                  id="mobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543210"
                  value={mobile}
                  onChange={(e) => {
                    setMobile(e.target.value.replace(/\D/g, "").slice(0, 10));
                    if (error) setError("");
                    if (canProceedExistingOtp) setCanProceedExistingOtp(false);
                  }}
                  disabled={loading}
                  autoComplete="tel-national"
                />
              </div>
            </>
          )}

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

          {canProceedExistingOtp && hasValidCurrentTarget && (
            <button
              type="button"
              onClick={() =>
                goToOtpPage(
                  authMethod,
                  authMethod === "mobile" ? `+91${mobile.replace(/\D/g, "")}` : email.trim().toLowerCase(),
                  undefined,
                  cooldown > 0 ? cooldown : (authMethod === "mobile" ? 60 : 30),
                  true,
                )
              }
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

          <button type="submit" className="login-button" disabled={loading || demoLoading || cooldown > 0}>
            {loading
              ? "OTP भेजा जा रहा है..."
              : cooldown > 0
                ? `${cooldown}s प्रतीक्षा करें`
                : "OTP से आगे बढ़ें"}
            <ArrowRight size={18} />
          </button>

          <div className="login-demo-divider" aria-hidden="true">
            <span>या सीधे डैशबोर्ड देखें</span>
          </div>

          <button
            type="button"
            className="login-demo-button"
            onClick={handleDemoLogin}
            disabled={loading || demoLoading}
          >
            <Sparkles size={17} />
            <span>{demoLoading ? "Demo डैशबोर्ड खुल रहा है..." : "Live Demo खाता खोलें (बिना OTP)"}</span>
          </button>
          <p className="login-demo-hint">
            Recruiters व नए उपयोगकर्ताओं के लिए — पहले से भरे खेत, फसल और मंडी डेटा के साथ तुरंत प्रीव्यू।
          </p>

          <p className="login-note">
            <ShieldCheck size={15} />
            आपकी पहचान और खेत का डेटा पूरी तरह सुरक्षित रहता है।
          </p>
        </form>

        <p className="login-footer">FarmWise • स्मार्ट कृषि प्रबंधन प्लेटफ़ॉर्म</p>
      </div>
    </div>
  );
}

export default Login;
