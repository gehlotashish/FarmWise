import { AlertCircle, RefreshCw } from "lucide-react";
import "./ui.css";

function ErrorState({
  title = "डेटा लोड नहीं हो सका",
  message,
  onRetry,
  retryLabel = "पुनः प्रयास करें",
  inline = false,
}) {
  if (inline) {
    return (
      <div className="fw-inline-error" role="alert">
        <span>{message || title}</span>
        {onRetry && (
          <button type="button" className="fw-btn fw-btn-outline" onClick={onRetry}>
            <RefreshCw size={14} />
            {retryLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="fw-state-box error" role="alert">
      <div className="fw-state-icon">
        <AlertCircle size={28} />
      </div>
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {onRetry && (
        <button type="button" className="fw-btn fw-btn-primary" onClick={onRetry}>
          <RefreshCw size={15} />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export default ErrorState;
