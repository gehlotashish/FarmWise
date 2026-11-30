import "./ui.css";

function ChartCard({ title, subtitle, action, children }) {
  return (
    <section className="fw-card">
      <div className="fw-card-header">
        <div>
          <h2 className="fw-card-title">{title}</h2>
          {subtitle && <p className="fw-card-subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function BarChartList({ items = [], formatValue }) {
  const maxVal = items.reduce((m, item) => Math.max(m, Number(item.value || 0)), 0) || 1;
  return (
    <div className="fw-chart-bars">
      {items.map((item, idx) => {
        const val = Math.max(0, Number(item.value || 0));
        const pct = Math.min(100, Math.round((val / maxVal) * 100));
        return (
          <div className="fw-chart-row" key={item.key || item.label || idx}>
            <div className="fw-chart-row-head">
              <strong>{item.label}</strong>
              <span>{formatValue ? formatValue(val, item) : val}</span>
            </div>
            <div className="fw-chart-track">
              <div
                className="fw-chart-fill"
                style={{
                  width: `${pct}%`,
                  background: item.color || undefined,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default ChartCard;
