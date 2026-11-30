import "./ui.css";

function SummaryCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "green",
  highlight = false,
  onClick,
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`fw-summary-card ${highlight ? "highlight" : ""} ${onClick ? "clickable" : ""}`}
      onClick={onClick}
    >
      {Icon && (
        <div className={`fw-summary-icon ${tone}`}>
          <Icon size={22} strokeWidth={2} />
        </div>
      )}
      <div className="fw-summary-body">
        <span className="fw-summary-label">{label}</span>
        <strong className="fw-summary-value">{value}</strong>
        {hint && <span className="fw-summary-hint">{hint}</span>}
      </div>
    </Tag>
  );
}

export default SummaryCard;
