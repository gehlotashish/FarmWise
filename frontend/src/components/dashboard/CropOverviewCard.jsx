import { Sprout, ArrowRight, Plus, Camera, CalendarDays } from "lucide-react";
import { getCropThumbnail } from "./cropAssets";
import { formatArea } from "../../utils/areaUnits";

function CropOverviewCard({
  crops,
  cropConfigs,
  areaUnit = "acre",
  loading = false,
  getCropAge,
  getCropStage,
  getCropProgress,
  formatDate,
  onViewAll,
  onCheckDisease,
}) {
  const displayCrops = crops.slice(0, 2);

  return (
    <section className="panel-card crops-panel" aria-label="मेरी फसलें">
      <div className="panel-header">
        <div className="panel-title">
          <Sprout size={19} className="panel-title-icon" />
          <h2>मेरी फसलें</h2>
        </div>

        <button type="button" className="text-link-btn" onClick={onViewAll}>
          {crops.length > 0 ? `सभी देखें (${crops.length})` : "सभी देखें"}
          <ArrowRight size={15} />
        </button>
      </div>

      {loading && crops.length === 0 ? (
        <div className="crops-list" aria-busy="true">
          {[1, 2].map((idx) => (
            <div key={idx} className="crop-summary-item crop-skel-item">
              <div className="stat-skel-line med" />
              <div className="stat-skel-line short" style={{ marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : displayCrops.length > 0 ? (
        <div className="crops-list">
          {displayCrops.map((crop) => {
            const age = getCropAge(crop.sowingDate);
            const config = cropConfigs[crop.crop] || cropConfigs.default || null;
            const stage =
              age === null
                ? "अवस्था उपलब्ध नहीं"
                : age < 0
                  ? "आगामी बुवाई"
                  : getCropStage(crop.crop, age, config);
            const progress =
              age === null || age < 0 ? 0 : getCropProgress(crop.crop, age, config);
            const daysBadge =
              age === null ? "—" : age < 0 ? "आगामी" : `${age} दिन`;
            const avgDuration = config?.duration?.average || config?.duration?.avg || null;
            const daysToHarvest =
              age !== null && age >= 0 && avgDuration ? Math.max(0, Math.round(avgDuration - age)) : null;

            return (
              <div
                key={crop._id || crop.id}
                className="crop-summary-item"
                onClick={onViewAll}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onViewAll();
                  }
                }}
              >
                <div className="crop-summary-top">
                  <img
                    src={getCropThumbnail(crop.crop)}
                    alt={crop.crop}
                    className="crop-summary-thumb"
                  />

                  <div className="crop-summary-meta">
                    <div className="crop-summary-title-row">
                      <h3>{crop.crop}</h3>
                      <span className="crop-days-badge">{daysBadge}</span>
                    </div>

                    <p className="crop-area-line">
                      {formatArea(crop.area, areaUnit, 1)}
                    </p>
                    <p className="crop-sowing-line">
                      बुवाई: {formatDate(crop.sowingDate)}
                    </p>
                  </div>
                </div>

                <div className="crop-stage-row">
                  <div className="crop-stage-label">
                    विकास चरण: <strong>{stage}</strong>
                  </div>
                  {daysToHarvest !== null && (
                    <span className="crop-harvest-chip">
                      <CalendarDays size={12} />
                      {daysToHarvest === 0 ? "कटाई तैयार" : `~${daysToHarvest} दिन में कटाई`}
                    </span>
                  )}
                </div>

                <div className="crop-progress-row">
                  <div className="crop-progress-track">
                    <div
                      className="crop-progress-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <span className="crop-progress-pct">{progress}%</span>
                </div>

                {onCheckDisease && (
                  <div className="crop-card-actions">
                    <button
                      type="button"
                      className="crop-mini-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCheckDisease(crop);
                      }}
                    >
                      <Camera size={13} />
                      रोग जांचें
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="panel-empty">
          <p>अभी कोई सक्रिय फसल नहीं जोड़ी गई है।</p>
          <button type="button" className="primary-pill-btn" onClick={onViewAll}>
            <Plus size={16} />
            फसल जोड़ें
          </button>
        </div>
      )}
    </section>
  );
}

export default CropOverviewCard;
