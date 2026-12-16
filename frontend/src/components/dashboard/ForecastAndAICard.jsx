import {
  Sun,
  CloudSun,
  Cloud,
  CloudRain,
  CloudFog,
  Droplets,
  ChevronRight,
  ArrowRight,
} from "lucide-react";

const getConditionIcon = (condition = "", rainChance = 0) => {
  const c = String(condition).toLowerCase();
  if (rainChance >= 55 || /बारिश|बूंदाबांदी|गरज|rain/.test(c)) {
    return { Icon: CloudRain, color: "#2b82d4" };
  }
  if (/भारी बादल|overcast/.test(c)) {
    return { Icon: Cloud, color: "#6c8499" };
  }
  if (/आंशिक बादल|बादल|cloud/.test(c)) {
    return { Icon: CloudSun, color: "#e59a24" };
  }
  if (/धुंध|कोहरा|fog/.test(c)) {
    return { Icon: CloudFog, color: "#7d8c85" };
  }
  return { Icon: Sun, color: "#f59e0b" };
};

const getShortDayLabel = (dateStr, index) => {
  if (index === 0) return "आज";
  if (index === 1) return "कल";
  const shortDays = ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"];
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return `दिन ${index + 1}`;
  return shortDays[parsed.getDay()];
};

function AIRobotIllustration() {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="ai-robot-svg"
    >
      <circle cx="32" cy="8" r="3.5" fill="#269B4B" />
      <rect x="30.5" y="10" width="3" height="7" rx="1.5" fill="#145A32" />
      <rect x="14" y="16" width="36" height="28" rx="12" fill="#145A32" />
      <rect x="19" y="22" width="26" height="16" rx="7" fill="#E7F4E6" />
      <circle cx="26.5" cy="29.5" r="2.8" fill="#064E35" />
      <circle cx="37.5" cy="29.5" r="2.8" fill="#064E35" />
      <path d="M27.5 34C29.3 35.8 34.7 35.8 36.5 34" stroke="#269B4B" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="8" y="25" width="5" height="10" rx="2.5" fill="#269B4B" />
      <rect x="51" y="25" width="5" height="10" rx="2.5" fill="#269B4B" />
      <path d="M21 48C21 44.6863 23.6863 42 27 42H37C40.3137 42 43 44.6863 43 48V53C43 54.6569 41.6569 56 40 56H24C22.3431 56 21 54.6569 21 53V48Z" fill="#269B4B" />
      <path d="M32 45.5C32 45.5 35.5 47 35.5 50C35.5 51.9 34 53.2 32 53.2C30 53.2 28.5 51.9 28.5 50C28.5 47 32 45.5 32 45.5Z" fill="#E7F4E6" />
    </svg>
  );
}

function ForecastAndAICard({
  forecastDays,
  forecastLoading,
  forecastError,
  onOpenAI,
}) {
  const upcomingRainMax = Array.isArray(forecastDays) && forecastDays.length > 0
    ? Math.max(...forecastDays.slice(0, 2).map((d) => Number(d?.rainChance || 0)))
    : 0;
  const sprayHint = upcomingRainMax >= 50
    ? `बारिश की संभावना (${upcomingRainMax}%) — छिड़काव व सिंचाई टालें`
    : "मौसम अनुकूल — छिड़काव और खेत कार्य के लिए उपयुक्त";

  return (
    <div className="right-column-stack">
      {/* 5-Day Weather Forecast */}
      <section className="panel-card forecast-panel" aria-label="मौसम पूर्वानुमान">
        <div className="panel-header">
          <div className="panel-title">
            <h2>
              मौसम पूर्वानुमान <span>(5 दिन)</span>
            </h2>
          </div>
          <button
            type="button"
            className="icon-chevron-btn"
            onClick={() => onOpenAI("अगले 5 दिनों का मौसम और खेती की सलाह बताएं")}
            aria-label="मौसम विस्तार से पूछें"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {forecastLoading ? (
          <p className="panel-status-text">पूर्वानुमान लोड हो रहा है...</p>
        ) : forecastError || !forecastDays?.length ? (
          <p className="panel-status-text">5-दिन का पूर्वानुमान उपलब्ध नहीं है।</p>
        ) : (
          <>
            <p className={`forecast-spray-hint ${upcomingRainMax >= 50 ? "warn" : "ok"}`}>
              {sprayHint}
            </p>
            <div className="forecast-days-row">
              {forecastDays.slice(0, 5).map((day, idx) => {
                const { Icon, color } = getConditionIcon(day.condition, day.rainChance);
                const rain = Math.round(Number(day.rainChance || 0));
                return (
                  <button
                    type="button"
                    key={day.date || idx}
                    className={`forecast-day-col ${idx === 0 ? "today" : ""}`}
                    onClick={() =>
                      onOpenAI(`${day.dateHi || getShortDayLabel(day.date, idx)} को ${day.condition} (${day.tempMin}–${day.tempMax}°C, बारिश ${rain}%) के अनुसार खेती की सलाह दें।`)
                    }
                    title={`${day.condition} • बारिश ${rain}%`}
                  >
                    <span className="forecast-day-name">{getShortDayLabel(day.date, idx)}</span>
                    <span className="forecast-day-icon">
                      <Icon size={24} color={color} strokeWidth={2} />
                    </span>
                    <strong className="forecast-temp-max">{day.tempMax}°</strong>
                    <span className="forecast-temp-min">{day.tempMin}°</span>
                    <span className={`forecast-rain-chip ${rain >= 50 ? "high" : ""}`}>
                      <Droplets size={10} />
                      {rain}%
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* AI Assistant Promo Card */}
      <section
        className="ai-promo-card"
        onClick={() => onOpenAI()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenAI();
          }
        }}
        aria-label="AI सहायक खोलें"
      >
        <div className="ai-promo-illustration">
          <AIRobotIllustration />
        </div>

        <div className="ai-promo-body">
          <h2>AI सहायक</h2>
          <p>फसल, रोग, खाद और लाभ से जुड़े सवालों का तुरंत जवाब पाएँ</p>
        </div>

        <span className="ai-promo-arrow" aria-hidden="true">
          <ArrowRight size={20} />
        </span>
      </section>
    </div>
  );
}

export default ForecastAndAICard;
