import "./ui.css";

function LoadingSkeleton({ count = 3, variant = "cards" }) {
  if (variant === "table") {
    return (
      <div className="fw-card" aria-busy="true" aria-label="लोड हो रहा है">
        <div className="fw-form-grid">
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} className="fw-skeleton-line" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="fw-skeleton-grid" aria-busy="true" aria-label="लोड हो रहा है">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="fw-skeleton-card">
          <div className="fw-skeleton-line sm" />
          <div className="fw-skeleton-line lg" />
          <div className="fw-skeleton-line" />
        </div>
      ))}
    </div>
  );
}

export default LoadingSkeleton;
