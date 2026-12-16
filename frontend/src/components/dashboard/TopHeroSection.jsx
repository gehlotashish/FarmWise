import { useEffect, useMemo, useState } from "react";
import {
  MapPin,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Wind,
  Droplets,
  Sun,
  CloudSun,
  Cloud,
  CloudRain,
  CloudFog,
  Leaf,
  TrendingUp,
  TrendingDown,
  CalendarClock,
  Camera,
} from "lucide-react";
import heroImage from "../../assets/farmwise-hero.png";
import { getCropAsset } from "./cropAssets";

const renderWeatherSymbol = (condition = "", rainChance = 0) => {
  const c = String(condition).toLowerCase();
  if (rainChance >= 55 || /बारिश|बूंदाबांदी|गरज|rain/.test(c)) {
    return <CloudRain size={44} color="#e0f2fe" strokeWidth={1.8} />;
  }
  if (/भारी बादल|overcast/.test(c)) {
    return <Cloud size={44} color="#e2e8f0" strokeWidth={1.8} />;
  }
  if (/आंशिक बादल|बादल|cloud/.test(c)) {
    return <CloudSun size={44} color="#fde047" strokeWidth={1.8} />;
  }
  if (/धुंध|कोहरा|fog/.test(c)) {
    return <CloudFog size={44} color="#e2e8f0" strokeWidth={1.8} />;
  }
  return <Sun size={44} color="#fde047" strokeWidth={1.8} />;
};

function TopHeroSection({
  weatherLocation,
  weatherData,
  todayForecast,
  weatherLoading,
  weatherError,
  featuredMandi,
  mandiSlides = [],
  mandiLoading,
  mandiError,
  dueTodayCount = 0,
  activeCropCount = 0,
  onNavigate,
}) {
  const slides = useMemo(() => {
    if (Array.isArray(mandiSlides) && mandiSlides.length > 0) return mandiSlides;
    return featuredMandi ? [featuredMandi] : [];
  }, [mandiSlides, featuredMandi]);

  const [slideIndex, setSlideIndex] = useState(0);
  const [slideshowPaused, setSlideshowPaused] = useState(false);

  useEffect(() => {
    if (slides.length <= 1 || slideshowPaused) return undefined;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 2000);
    return () => clearInterval(timer);
  }, [slides.length, slideshowPaused]);

  const activeIndex = slides.length > 0 ? slideIndex % slides.length : 0;
  const activeMandi = slides[activeIndex] || featuredMandi || null;

  const formatPrice = (val) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
    return `₹${Number(val).toLocaleString("en-IN")}`;
  };

  const renderMandiDelta = () => {
    if (!activeMandi) return null;
    const modal = Number(activeMandi.modalPrice);
    const min = Number(activeMandi.minPrice);
    const max = Number(activeMandi.maxPrice);

    if (Number.isFinite(modal) && Number.isFinite(min) && min > 0 && modal > min) {
      const diff = Math.round(modal - min);
      const pct = ((diff / min) * 100).toFixed(1);
      return (
        <span className="mandi-change up">
          <TrendingUp size={13} />
          +₹{diff.toLocaleString("en-IN")} ({pct}%)
        </span>
      );
    }

    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      return (
        <span className="mandi-change neutral">
          रेंज: {formatPrice(min)} – {formatPrice(max)}
        </span>
      );
    }

    if (Number.isFinite(modal) && Number.isFinite(min) && modal < min) {
      const diff = Math.round(min - modal);
      const pct = ((diff / min) * 100).toFixed(1);
      return (
        <span className="mandi-change down">
          <TrendingDown size={13} />
          -₹{diff.toLocaleString("en-IN")} ({pct}%)
        </span>
      );
    }

    return null;
  };

  const mandiCropLabel = activeMandi?.crop || "लहसुन";
  const mandiPlace = activeMandi?.market || activeMandi?.district || weatherLocation || "मंडी";
  const mandiDateLabel = activeMandi?.arrivalDate
    ? new Date(activeMandi.arrivalDate).toLocaleDateString("hi-IN", { day: "2-digit", month: "short" })
    : "";
  const cropAsset = getCropAsset(mandiCropLabel);

  const heroStatus = useMemo(() => {
    if (dueTodayCount > 0) {
      return {
        text: `आज ${dueTodayCount} जरूरी कृषि कार्य देय हैं`,
        cta: "कार्य देखें",
        route: "/calendar",
        Icon: CalendarClock,
      };
    }
    if ((todayForecast?.rainChance || 0) >= 55) {
      return {
        text: `आज बारिश की संभावना (${todayForecast.rainChance}%)`,
        cta: "मौसम सलाह लें",
        route: "/ai",
        state: { initialPrompt: "आज बारिश की संभावना है, मेरी फसल के लिए क्या सावधानी रखें?" },
        Icon: CloudRain,
      };
    }
    if (activeCropCount === 0) {
      return {
        text: "अपनी पहली फसल जोड़कर ट्रैक करें",
        cta: "फसल जोड़ें",
        route: "/crops",
        Icon: Leaf,
      };
    }
    return {
      text: "फसल स्वास्थ्य जाँचें या सलाह लें",
      cta: "AI Crop Doctor",
      route: "/crop-doctor",
      Icon: Camera,
    };
  }, [dueTodayCount, todayForecast?.rainChance, activeCropCount]);

  return (
    <section className="top-dashboard-grid" aria-label="मुख्य सारांश">
      {/* CARD 1 – SMART FARM HERO BANNER */}
      <div className="hero-banner-card">
        <img
          src={heroImage}
          alt="हरियाली से भरा खेत और ट्रैक्टर"
          className="hero-banner-img"
        />
        <div className="hero-banner-overlay" />

        <div className="hero-banner-content">
          <span className="hero-leaf-badge top" aria-hidden="true">
            <Leaf size={14} />
          </span>

          <h2>
            बेहतर योजना,
            <br />
            अधिक उत्पादन,
            <br />
            ज्यादा लाभ
          </h2>

          <div className="hero-smart-bar">
            <span className="hero-smart-pill">
              <heroStatus.Icon size={14} />
              {heroStatus.text}
            </span>
            <button
              type="button"
              className="hero-smart-cta"
              onClick={() =>
                onNavigate(heroStatus.route, heroStatus.state ? { state: heroStatus.state } : undefined)
              }
            >
              {heroStatus.cta}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* CARD 2 – WEATHER */}
      <div className="weather-hero-card">
        <div className="weather-hero-top">
          <div className="weather-location-pill">
            <MapPin size={15} />
            <span>{weatherLocation || "आपका क्षेत्र"}</span>
          </div>

          <button
            type="button"
            className="weather-arrow-btn"
            onClick={() =>
              onNavigate("/ai", {
                state: { initialPrompt: "अगले कुछ दिनों का मौसम कैसा रहेगा और फसल के लिए क्या सावधानी रखें?" },
              })
            }
            aria-label="मौसम सलाह देखें"
          >
            <ArrowRight size={15} />
          </button>
        </div>

        <div className="weather-hero-main">
          <div className="weather-hero-icon">
            {renderWeatherSymbol(weatherData?.condition, weatherData?.rainChance)}
          </div>

          <div className="weather-hero-temp">
            <strong>
              {weatherLoading ? "--" : weatherError || !weatherData ? "--" : `${weatherData.temperature}°C`}
            </strong>
          </div>

          <div className="weather-hero-condition">
            <span>
              {weatherLoading
                ? "लोड हो रहा है..."
                : weatherError || !weatherData
                  ? "उपलब्ध नहीं"
                  : weatherData.condition}
            </span>
          </div>
        </div>

        <div className="weather-hero-footer">
          <div className="weather-stat-range">
            <small>आज</small>
            <span>
              {todayForecast
                ? `${todayForecast.tempMax}° / ${todayForecast.tempMin}°`
                : weatherData
                  ? `${weatherData.temperature}° / ${weatherData.temperature}°`
                  : "-- / --"}
            </span>
          </div>

          <div className="weather-stat-chip">
            <Wind size={15} />
            <span>{weatherLoading || !weatherData ? "--" : `${weatherData.windSpeed} km/h`}</span>
          </div>

          <div className="weather-stat-chip">
            <Droplets size={15} />
            <span>{weatherLoading || !weatherData ? "--" : `${weatherData.humidity}%`}</span>
          </div>
        </div>
      </div>

      {/* CARD 3 – MANDI PRICE SLIDESHOW */}
      <div
        className="mandi-hero-card"
        onClick={() => onNavigate("/mandi")}
        onMouseEnter={() => setSlideshowPaused(true)}
        onMouseLeave={() => setSlideshowPaused(false)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onNavigate("/mandi");
          }
        }}
        aria-label="आज का मंडी भाव देखें"
      >
        <div className="mandi-hero-header">
          <div>
            <h2>आज का मंडी भाव</h2>
            <p className="mandi-hero-location">
              ({mandiPlace}{mandiDateLabel ? ` • ${mandiDateLabel}` : ""})
            </p>
          </div>
          <div className="mandi-header-right">
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  className="mandi-nav-btn"
                  aria-label="पिछली फसल"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
                  }}
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="mandi-slide-counter" aria-hidden="true">
                  {activeIndex + 1}/{slides.length}
                </span>
                <button
                  type="button"
                  className="mandi-nav-btn"
                  aria-label="अगली फसल"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlideIndex((prev) => (prev + 1) % slides.length);
                  }}
                >
                  <ChevronRight size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        {mandiLoading ? (
          <p className="mandi-hero-status">मंडी भाव लोड हो रहे हैं...</p>
        ) : mandiError ? (
          <p className="mandi-hero-status error">मंडी भाव उपलब्ध नहीं हैं</p>
        ) : !activeMandi ? (
          <p className="mandi-hero-status">फिलहाल कोई मंडी भाव उपलब्ध नहीं है</p>
        ) : (
          <>
            <div key={`${activeMandi.id}-${activeIndex}`} className="mandi-hero-body mandi-slide-in">
              {cropAsset.matched ? (
                <img
                  src={cropAsset.image}
                  alt={mandiCropLabel}
                  className="mandi-crop-thumb"
                />
              ) : (
                <div className="mandi-crop-thumb-fallback" aria-hidden="true">
                  {cropAsset.emoji}
                </div>
              )}
              <div className="mandi-hero-details">
                <span className="mandi-crop-name">{mandiCropLabel}</span>
                <strong className="mandi-crop-price">
                  {formatPrice(activeMandi.modalPrice)}{" "}
                  <small>/ क्विंटल</small>
                </strong>
                {renderMandiDelta()}
              </div>
            </div>

            {slides.length > 1 && (
              <div className="mandi-slide-dots" role="tablist" aria-label="मंडी स्लाइड चुनें">
                {slides.map((item, idx) => (
                  <button
                    key={`${item.id}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeIndex}
                    aria-label={`${item.crop} भाव देखें`}
                    className={`mandi-dot ${idx === activeIndex ? "active" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSlideIndex(idx);
                    }}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default TopHeroSection;
