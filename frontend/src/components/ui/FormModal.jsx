import { useEffect } from "react";
import { X } from "lucide-react";
import "./ui.css";

function FormModal({
  open,
  title,
  subtitle,
  onClose,
  onSubmit,
  submitLabel = "सेव करें",
  cancelLabel = "रद्द करें",
  saving = false,
  error = "",
  children,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  return (
    <div
      className="fw-modal-overlay"
      onClick={() => !saving && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <form
        className="fw-modal"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(e);
        }}
      >
        <div className="fw-modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="fw-icon-btn"
            onClick={onClose}
            disabled={saving}
            aria-label="बंद करें"
          >
            <X size={18} />
          </button>
        </div>

        <div className="fw-form-grid">{children}</div>

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <div className="fw-modal-actions">
          <button
            type="button"
            className="fw-btn fw-btn-outline"
            onClick={onClose}
            disabled={saving}
          >
            {cancelLabel}
          </button>
          <button type="submit" className="fw-btn fw-btn-primary" disabled={saving}>
            {saving ? "सेव हो रहा है..." : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

export default FormModal;
