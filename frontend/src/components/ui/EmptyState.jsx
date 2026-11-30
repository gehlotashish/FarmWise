import { Sprout } from "lucide-react";
import "./ui.css";

function EmptyState({ icon: Icon = Sprout, title, description, actionLabel, onAction }) {
  return (
    <div className="fw-state-box">
      <div className="fw-state-icon">
        <Icon size={28} />
      </div>
      {title && <h3>{title}</h3>}
      {description && <p>{description}</p>}
      {actionLabel && onAction && (
        <button type="button" className="fw-btn fw-btn-primary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export default EmptyState;
