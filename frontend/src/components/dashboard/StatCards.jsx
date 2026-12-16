import { LandPlot, Sprout, TrendingUp, Coins } from "lucide-react";
import { formatArea } from "../../utils/areaUnits";
import SummaryCard from "../ui/SummaryCard";

function StatCards({
  totalLandArea,
  areaUnit = "acre",
  activeCropCount,
  fieldCount = 0,
  estimatedYieldQuintal,
  estimatedProfit,
  loading = false,
  onNavigate,
}) {
  const formatINR = (amount) => {
    const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
    return `₹${safe.toLocaleString("en-IN")}`;
  };

  if (loading) {
    return (
      <section className="stats-grid" aria-label="खेत के मुख्य आँकड़े लोड हो रहे हैं" aria-busy="true">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="fw-summary-card stat-skeleton-card">
            <div className="stat-skel-icon" />
            <div className="fw-summary-body" style={{ flex: 1 }}>
              <span className="stat-skel-line short" />
              <span className="stat-skel-line tall" />
              <span className="stat-skel-line med" />
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="stats-grid" aria-label="खेत के मुख्य आँकड़े">
      <SummaryCard
        icon={LandPlot}
        label="कुल भूमि"
        value={formatArea(totalLandArea, areaUnit, 1)}
        hint={`${fieldCount} पंजीकृत खेत`}
        tone="green"
        onClick={() => onNavigate("/fields")}
      />
      <SummaryCard
        icon={Sprout}
        label="सक्रिय फसल"
        value={String(activeCropCount ?? 0)}
        hint="खेतों में लगी फसलें"
        tone="dark"
        onClick={() => onNavigate("/crops")}
      />
      <SummaryCard
        icon={TrendingUp}
        label="अनुमानित उत्पादन"
        value={`${Number.isFinite(estimatedYieldQuintal) ? Math.round(estimatedYieldQuintal) : 0} क्विंटल`}
        hint="फसल कॉन्फ़िग अनुसार"
        tone="green"
        onClick={() => onNavigate("/profit")}
      />
      <SummaryCard
        icon={Coins}
        label="अनुमानित लाभ"
        value={formatINR(estimatedProfit)}
        hint="कुल शुद्ध अनुमान"
        tone="amber"
        onClick={() => onNavigate("/profit")}
      />
    </section>
  );
}

export default StatCards;
