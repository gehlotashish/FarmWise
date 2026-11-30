import "./ui.css";

function StatusBadge({ children, variant = "neutral", icon: Icon }) {
  return (
    <span className={`fw-badge ${variant}`}>
      {Icon && <Icon size={13} />}
      {children}
    </span>
  );
}

export default StatusBadge;
