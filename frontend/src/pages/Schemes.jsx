import { useCallback, useEffect, useState } from "react";
import {
  Landmark,
  ShieldCheck,
  CreditCard,
  Sprout,
  Droplets,
  Store,
  ExternalLink,
  CheckCircle2,
  X,
} from "lucide-react";
import { getSchemes } from "../services/api";
import {
  PageHeader,
  SummaryCard,
  SearchBar,
  StatusBadge,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
} from "../components/ui";
import "./Schemes.css";

const SCHEME_ICONS = {
  landmark: Landmark,
  shield: ShieldCheck,
  "credit-card": CreditCard,
  sprout: Sprout,
  droplets: Droplets,
  store: Store,
};

const CATEGORY_OPTIONS = [
  { id: "all", label: "सभी योजनाएँ" },
  { id: "income", label: "प्रत्यक्ष लाभ" },
  { id: "insurance", label: "फसल बीमा" },
  { id: "credit", label: "कृषि ऋण" },
  { id: "soil", label: "मृदा स्वास्थ्य" },
  { id: "irrigation", label: "सिंचाई" },
  { id: "market", label: "बाजार" },
];

function Schemes() {
  const [schemes, setSchemes] = useState([]);
  const [category, setCategory] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [selectedScheme, setSelectedScheme] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSchemes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getSchemes({
        category,
        search: searchText.trim() || undefined,
      });
      setSchemes(Array.isArray(response?.data) ? response.data : []);
    } catch (err) {
      setError(err.message || "सरकारी योजनाएँ लोड नहीं हो सकीं।");
    } finally {
      setLoading(false);
    }
  }, [category, searchText]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSchemes();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadSchemes]);

  return (
    <section className="fw-page schemes-page-v2">
      <PageHeader
        eyebrow="कल्याणकारी योजनाएँ"
        title="सरकारी योजनाएँ"
        subtitle="किसानों के लिए प्रमुख केंद्र व राज्य कृषि योजनाओं की पात्रता, लाभ और आवेदन लिंक।"
      />

      <div className="fw-grid-3">
        <SummaryCard icon={Landmark} label="उपलब्ध योजनाएँ" value={String(schemes.length)} tone="green" highlight />
        <SummaryCard icon={ShieldCheck} label="बीमा व ऋण सहायता" value="PMFBY • KCC" tone="dark" />
        <SummaryCard icon={Sprout} label="सिंचाई व मंडी" value="PMKSY • e-NAM" tone="blue" />
      </div>

      <div className="fw-toolbar">
        <SearchBar
          value={searchText}
          onChange={setSearchText}
          placeholder="योजना का नाम, लाभ या पात्रता खोजें..."
        />
      </div>

      <div className="schemes-filters" role="tablist" aria-label="योजना श्रेणी">
        {CATEGORY_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`scheme-filter-btn ${category === opt.id ? "active" : ""}`}
            onClick={() => setCategory(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error && <ErrorState inline message={error} onRetry={loadSchemes} />}

      {loading ? (
        <LoadingSkeleton count={4} />
      ) : schemes.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="कोई योजना नहीं मिली"
          description="चयनित श्रेणी या खोज शब्द बदलकर देखें।"
        />
      ) : (
        <div className="schemes-grid">
          {schemes.map((scheme) => {
            const Icon = SCHEME_ICONS[scheme.icon] || Landmark;
            return (
              <article className="fw-card scheme-card-v2" key={scheme._id || scheme.slug}>
                <div className="scheme-card-top">
                  <div className="scheme-icon">
                    <Icon size={22} />
                  </div>
                  <StatusBadge variant="success">{scheme.badge}</StatusBadge>
                </div>

                <h2>{scheme.title}</h2>
                <p className="scheme-desc">{scheme.description}</p>

                <div className="scheme-meta-box">
                  <CheckCircle2 size={15} color="#237A45" />
                  <span><strong>पात्रता:</strong> {scheme.eligibility}</span>
                </div>

                <div className="scheme-footer">
                  <button
                    type="button"
                    className="fw-btn fw-btn-outline"
                    onClick={() => setSelectedScheme(scheme)}
                  >
                    विवरण देखें
                  </button>
                  <a
                    href={scheme.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="fw-btn fw-btn-secondary"
                  >
                    आधिकारिक पोर्टल
                    <ExternalLink size={14} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedScheme && (
        <div
          className="fw-modal-overlay"
          onClick={() => setSelectedScheme(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="fw-modal" onClick={(e) => e.stopPropagation()}>
            <div className="fw-modal-header">
              <div>
                <StatusBadge variant="success">{selectedScheme.badge}</StatusBadge>
                <h2 style={{ marginTop: "8px" }}>{selectedScheme.title}</h2>
              </div>
              <button
                type="button"
                className="fw-icon-btn"
                onClick={() => setSelectedScheme(null)}
                aria-label="बंद करें"
              >
                <X size={18} />
              </button>
            </div>
            <div className="scheme-modal-body">
              <div>
                <h4>मुख्य लाभ</h4>
                <p>{selectedScheme.description}</p>
              </div>
              <div>
                <h4>पात्रता</h4>
                <p>{selectedScheme.eligibility}</p>
              </div>
              <div>
                <h4>आवेदन प्रक्रिया</h4>
                <p>
                  आधिकारिक सरकारी पोर्टल पर जाकर आधार नंबर, बैंक खाता विवरण और भूमि रिकॉर्ड के साथ ऑनलाइन या नज़दीकी CSC केंद्र के माध्यम से आवेदन करें।
                </p>
              </div>
            </div>
            <div className="fw-modal-actions">
              <button type="button" className="fw-btn fw-btn-outline" onClick={() => setSelectedScheme(null)}>
                बंद करें
              </button>
              <a
                href={selectedScheme.link}
                target="_blank"
                rel="noopener noreferrer"
                className="fw-btn fw-btn-primary"
              >
                आवेदन पोर्टल खोलें
                <ExternalLink size={15} />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default Schemes;
