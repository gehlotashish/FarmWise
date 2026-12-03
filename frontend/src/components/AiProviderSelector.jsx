import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { getAiProviders } from "../services/api";
import { saveAiProvider } from "../utils/aiProvider";
import "./AiProviderSelector.css";

const FALLBACK_PROVIDERS = [
  { id: "auto", label: "ऑटो", available: true },
  { id: "gemini", label: "Krishi Pro", available: true },
  { id: "nvidia", label: "Krishi Smart", available: true },
];

let cachedProviderList = null;

export default function AiProviderSelector({ value, onChange, compact = false }) {
  const [providers, setProviders] = useState(cachedProviderList || FALLBACK_PROVIDERS);

  useEffect(() => {
    let active = true;
    if (cachedProviderList) return;
    getAiProviders()
      .then((res) => {
        if (!active) return;
        const list = res?.data?.providers;
        if (Array.isArray(list) && list.length > 0) {
          const normalized = list.map((p) => ({
            ...p,
            shortLabel: p.id === "auto" ? "ऑटो" : p.id === "gemini" ? "Krishi Pro" : "Krishi Smart",
          }));
          cachedProviderList = normalized;
          setProviders(normalized);
        }
      })
      .catch(() => {
        // Keep optimistic defaults when provider status endpoint is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelect = (id) => {
    saveAiProvider(id);
    onChange?.(id);
  };

  return (
    <div
      className={`fw-ai-provider-bar ${compact ? "is-compact" : ""}`}
      role="group"
      aria-label="AI प्रदाता चुनें"
    >
      {!compact && (
        <span className="fw-ai-provider-label">
          <Sparkles size={13} /> AI मॉडल:
        </span>
      )}
      <div className="fw-ai-provider-pills">
        {providers.map((item) => {
          const label = item.shortLabel || item.label || item.id;
          const isDisabled = item.available === false;
          return (
            <button
              key={item.id}
              type="button"
              className={value === item.id ? "active" : ""}
              disabled={isDisabled}
              title={
                isDisabled
                  ? `${label} सर्वर पर कॉन्फ़िगर नहीं है`
                  : item.id === "auto"
                    ? "Krishi Pro और Krishi Smart के बीच ऑटो-बैकअप"
                    : `${label} उपयोग करें`
              }
              onClick={() => handleSelect(item.id)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
