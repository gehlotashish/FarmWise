import { useEffect } from "react";
import { X, AlertTriangle } from "lucide-react";
import "./ui.css";

function ConfirmationModal({
  open,
  title = "पुष्टि करें",
  message,
  confirmLabel = "हटाएँ",
  cancelLabel = "रद्द करें",
  loading = false,
  danger = true,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fw-modal-overlay"
      onClick={() => !loading && onCancel()}
      role="dialog"
      aria-modal="true"
    >
      <div className="fw-modal sm" onClick={(e) => e.stopPropagation()}>
        <div className="fw-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {danger && <AlertTriangle size={20} color="#B91C1C" />}
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="fw-icon-btn"
            onClick={onCancel}
            disabled={loading}
            aria-label="बंद करें"
          >
            <X size={18} />
          </button>
        </div>
        <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>{message}</p>
        <div className="fw-modal-actions">
          <button
            type="button"
            className="fw-btn fw-btn-outline"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`fw-btn ${danger ? "fw-btn-danger" : "fw-btn-primary"}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "प्रतीक्षा करें..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmationModal;
