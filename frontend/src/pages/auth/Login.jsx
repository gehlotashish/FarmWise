import { useState } from "react";
import { Leaf, Mail, ArrowRight, ShieldCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { requestOTP } from "../../services/api";
import "./Login.css";

function Login() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const redirectTo = location.state?.from || localStorage.getItem("farmwise_redirect_after_login");

  const handleContinue = async (e) => {
    if (e) e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("कृपया सही ईमेल एड्रेस दर्ज करें।");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const response = await requestOTP(trimmed);
      navigate("/otp", { state: { email: trimmed, devOtp: response.devOtp, from: redirectTo } });
    } catch (err) {
      setError(err.message || "OTP भेजने में समस्या आई। कृपया पुनः प्रयास करें।");
    } finally {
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
              }}
              disabled={loading}
              autoComplete="email"
            />
          </div>

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="login-button" disabled={loading}>
            {loading ? "OTP भेजा जा रहा है..." : "OTP से आगे बढ़ें"}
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
