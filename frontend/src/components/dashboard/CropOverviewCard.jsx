import { Sprout, ArrowRight, Plus } from "lucide-react";
import { getCropThumbnail } from "./cropAssets";
import { formatArea } from "../../utils/areaUnits";

function CropOverviewCard({
  crops,
  cropConfigs,
  areaUnit = "acre",
  getCropAge,
  getCropStage,
  getCropProgress,
  formatDate,
  onViewAll,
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
          सभी देखें
          <ArrowRight size={15} />
        </button>
      </div>

      {displayCrops.length > 0 ? (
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

                <div className="crop-stage-label">
                  विकास चरण: <strong>{stage}</strong>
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
