import {
  Store,
  Wheat,
  MapPin,
  RefreshCw,
  Filter,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getMandiPrices,
  getMandiStates,
  getMandiCommodities,
} from "../services/api";
import { getUserData } from "../utils/userData";
import { normalizeMandiDistrictName, normalizeMandiStateName } from "../utils/mandiFilters";
import {
  PageHeader,
  SummaryCard,
  SearchBar,
  FilterDropdown,
  DataTable,
  StatusBadge,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
  ChartCard,
  BarChartList,
} from "../components/ui";
import "./MandiPrices.css";

const formatPrice = (value) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "उपलब्ध नहीं";
  return `₹${Number(value).toLocaleString("en-IN")}`;
};

function MandiPrices() {
  const profile = getUserData()?.profile || {};
  const initialState = normalizeMandiStateName(profile.state);
  const initialDistrict = initialState === "Madhya Pradesh"
    ? normalizeMandiDistrictName(profile.district)
    : "";

  const [prices, setPrices] = useState([]);
  const [states, setStates] = useState([]);
  const [commodities, setCommodities] = useState([]);
  const [selectedState, setSelectedState] = useState(initialState);
  const [selectedDistrict, setSelectedDistrict] = useState(initialDistrict);
  const [selectedMarket, setSelectedMarket] = useState("");
  const [selectedCommodity, setSelectedCommodity] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [source, setSource] = useState("data.gov.in");
  const [updatedDate, setUpdatedDate] = useState("");
  const [isStale, setIsStale] = useState(false);
  const [total, setTotal] = useState(0);
  const autoWidenedRef = useRef(false);

  const loadMandiData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pricesOutcome, statesOutcome, commoditiesOutcome] = await Promise.allSettled([
        getMandiPrices({
          state: selectedState || undefined,
          district: selectedDistrict || undefined,
          market: selectedMarket || undefined,
          commodity: selectedCommodity || undefined,
        }),
        states.length === 0 ? getMandiStates() : Promise.resolve(null),
        getMandiCommodities(selectedState || undefined),
      ]);

      if (statesOutcome.status === "fulfilled" && statesOutcome.value?.data) {
        setStates(statesOutcome.value.data);
      }
      if (commoditiesOutcome.status === "fulfilled" && commoditiesOutcome.value?.data) {
        setCommodities(commoditiesOutcome.value.data);
      }

      if (pricesOutcome.status === "rejected") {
        throw pricesOutcome.reason;
      }

      const pricesRes = pricesOutcome.value;
      const rows = pricesRes.data || [];

      // If initial profile-defaulted district (e.g. Indore at 9 AM before upload) has 0 live records,
      // automatically widen once to the full state so the farmer immediately sees MP mandi rates.
      if (
        rows.length === 0 &&
        !autoWidenedRef.current &&
        initialDistrict &&
        selectedDistrict === initialDistrict &&
        selectedState === initialState
      ) {
        autoWidenedRef.current = true;
        setSelectedDistrict("");
        setInfoNotice(`${initialDistrict} जिले के आज के भाव अभी पोर्टल पर अपडेट नहीं हुए हैं — अभी ${selectedState} की अन्य मंडियों के भाव दिखाए जा रहे हैं।`);
        return;
      }

      setPrices(rows);
      setTotal(pricesRes.meta?.total ?? rows.length ?? 0);
      setSource(pricesRes.meta?.source || "data.gov.in");
      setUpdatedDate(pricesRes.meta?.updatedDate || "");
      setIsStale(Boolean(pricesRes.meta?.stale));
    } catch (err) {
      const rawMsg = String(err?.message || "");
      const lower = rawMsg.toLowerCase();
      if (lower.includes("rate limit")) {
        setError("मंडी सर्वर पर अभी अनुरोध सीमा (Rate Limit) पूरी हो गई है। कृपया 1-2 मिनट बाद पुनः प्रयास करें।");
      } else if (lower.includes("timed out") || lower.includes("timeout")) {
        setError("मंडी सर्वर से जवाब समय पर नहीं मिला। कृपया थोड़ी देर बाद पुनः प्रयास करें।");
      } else {
        setError(rawMsg || "मंडी भाव लोड करने में त्रुटि हुई। कृपया पुनः प्रयास करें।");
      }
      setPrices([]);
      setTotal(0);
      setIsStale(false);
    } finally {
      setLoading(false);
    }
  }, [selectedState, selectedDistrict, selectedMarket, selectedCommodity, states.length, initialDistrict, initialState]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMandiData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMandiData]);

  const districtOptions = useMemo(() => {
    const set = new Set();
    if (selectedDistrict) set.add(selectedDistrict);
    prices.forEach((p) => {
      if ((!selectedState || p.state === selectedState) && p.district) set.add(p.district);
    });
    return Array.from(set).sort();
  }, [prices, selectedState, selectedDistrict]);

  const marketOptions = useMemo(() => {
    const set = new Set();
    if (selectedMarket) set.add(selectedMarket);
    prices.forEach((p) => {
      if ((!selectedDistrict || p.district === selectedDistrict) && p.market) set.add(p.market);
    });
    return Array.from(set).sort();
  }, [prices, selectedDistrict, selectedMarket]);

  const cropOptions = useMemo(() => {
    const set = new Set(commodities);
    prices.forEach((p) => {
      if (p.crop) set.add(p.crop);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [prices, commodities]);

  const filteredPrices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return prices.filter((p) => {
      if (selectedCommodity && p.crop !== selectedCommodity) return false;
      if (selectedMarket && p.market !== selectedMarket) return false;
      if (selectedDistrict && p.district !== selectedDistrict) return false;
      if (q) {
        return (
          String(p.crop || "").toLowerCase().includes(q) ||
          String(p.market || "").toLowerCase().includes(q) ||
          String(p.district || "").toLowerCase().includes(q) ||
          String(p.state || "").toLowerCase().includes(q) ||
          String(p.variety || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [prices, selectedCommodity, selectedMarket, selectedDistrict, searchQuery]);

  const topComparisonItems = useMemo(() => {
    return filteredPrices
      .filter((p) => Number.isFinite(Number(p.modalPrice)) && Number(p.modalPrice) > 0)
      .slice(0, 6)
      .map((p, idx) => ({
        key: `${p.id}-${idx}`,
        label: `${p.crop} — ${p.market || p.district || "मंडी"}`,
        value: Number(p.modalPrice),
      }));
  }, [filteredPrices]);

  const columns = [
    {
      key: "crop",
      label: "फसल / किस्म",
      render: (row) => (
        <div className="mandi-crop-cell">
          <strong>{row.crop || "—"}</strong>
          {(row.variety || row.grade) && (
            <span>{[row.variety, row.grade].filter(Boolean).join(" • ")}</span>
          )}
        </div>
      ),
    },
    {
      key: "market",
      label: "मंडी",
      render: (row) => (
        <span className="mandi-loc-cell">
          <MapPin size={13} color="#237A45" />
          {row.market || "—"}
        </span>
      ),
    },
    { key: "district", label: "जिला" },
    { key: "state", label: "राज्य" },
    { key: "minPrice", label: "न्यूनतम", render: (row) => formatPrice(row.minPrice) },
    { key: "maxPrice", label: "अधिकतम", render: (row) => formatPrice(row.maxPrice) },
    {
      key: "modalPrice",
      label: "मोडल भाव (/ क्विंटल)",
      render: (row) => <StatusBadge variant="success">{formatPrice(row.modalPrice)}</StatusBadge>,
    },
    {
      key: "arrivalDate",
      label: "तिथि",
      render: (row) =>
        row.arrivalDate ? new Date(row.arrivalDate).toLocaleDateString("hi-IN") : "—",
    },
  ];

  const formattedUpdated = updatedDate
    ? new Date(updatedDate).toLocaleString("hi-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "लाइव डेटा";

  return (
    <section className="fw-page mandi-page-v2">
      <PageHeader
        eyebrow="AGMARKNET लाइव डेटा"
        title="मंडी भाव"
        subtitle={`भारत सरकार के आधिकारिक पोर्टल (${source}) से ताज़ा मंडी भाव प्रति क्विंटल में।`}
        actions={
          <button
            type="button"
            className="fw-btn fw-btn-secondary"
            onClick={loadMandiData}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "spin" : ""} />
            रीफ्रेश करें
          </button>
        }
      />

      <div className="fw-grid-3">
        <SummaryCard icon={Store} label="कुल रिकॉर्ड" value={String(total)} hint={`अपडेट: ${formattedUpdated}`} tone="green" highlight />
        <SummaryCard icon={MapPin} label="उपलब्ध राज्य" value={String(states.length)} tone="dark" />
        <SummaryCard icon={Wheat} label="उपलब्ध फसलें" value={String(cropOptions.length)} tone="blue" />
      </div>

      <div className="mandi-quick-presets" role="group" aria-label="त्वरित मंडी फ़िल्टर">
        <button
          type="button"
          className={`mandi-preset-chip ${selectedState === "Madhya Pradesh" && selectedDistrict === "Indore" ? "active" : ""}`}
          onClick={() => {
            setInfoNotice("");
            setSelectedState("Madhya Pradesh");
            setSelectedDistrict("Indore");
            setSelectedMarket("");
          }}
        >
          इंदौर मंडी (MP)
        </button>
        <button
          type="button"
          className={`mandi-preset-chip ${selectedState === "Madhya Pradesh" && !selectedDistrict ? "active" : ""}`}
          onClick={() => {
            setInfoNotice("");
            setSelectedState("Madhya Pradesh");
            setSelectedDistrict("");
            setSelectedMarket("");
          }}
        >
          मध्य प्रदेश (सभी मंडियाँ)
        </button>
        <button
          type="button"
          className={`mandi-preset-chip ${!selectedState && !selectedDistrict ? "active" : ""}`}
          onClick={() => {
            setInfoNotice("");
            setSelectedState("");
            setSelectedDistrict("");
            setSelectedMarket("");
            setSelectedCommodity("");
            setSearchQuery("");
          }}
        >
          पूरा भारत
        </button>
      </div>

      <div className="fw-toolbar">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="फसल, मंडी, जिला या राज्य खोजें..."
        />
        <FilterDropdown
          icon={MapPin}
          value={selectedState}
          onChange={(val) => {
            setSelectedState(val);
            setSelectedDistrict("");
            setSelectedMarket("");
          }}
          placeholder="सभी राज्य"
          options={states}
        />
        <FilterDropdown
          value={selectedDistrict}
          onChange={(val) => {
            setSelectedDistrict(val);
            setSelectedMarket("");
          }}
          placeholder="सभी जिले"
          options={districtOptions}
          disabled={!selectedState && districtOptions.length === 0}
        />
        <FilterDropdown
          value={selectedMarket}
          onChange={setSelectedMarket}
          placeholder="सभी मंडियाँ"
          options={marketOptions}
          disabled={marketOptions.length === 0}
        />
        <FilterDropdown
          icon={Wheat}
          value={selectedCommodity}
          onChange={setSelectedCommodity}
          placeholder="सभी फसलें"
          options={cropOptions}
        />
      </div>

      {infoNotice && !error && (
        <div className="mandi-stale-banner" role="status">
          {infoNotice}
        </div>
      )}

      {isStale && !error && (
        <div className="mandi-stale-banner" role="status">
          लाइव मंडी सर्वर अभी धीमा है — पिछले सहेजे गए ताज़ा मंडी भाव दिखाए जा रहे हैं।
        </div>
      )}

      {error && <ErrorState inline message={error} onRetry={loadMandiData} />}

      {loading ? (
        <LoadingSkeleton count={4} variant="table" />
      ) : filteredPrices.length === 0 ? (
        <EmptyState
          icon={Store}
          title="कोई मंडी भाव उपलब्ध नहीं हैं"
          description="कृपया राज्य/जिला/फसल फ़िल्टर बदलें या थोड़ी देर बाद रीफ्रेश करें।"
          actionLabel="सभी फ़िल्टर साफ़ करें"
          onAction={() => {
            setSelectedState("");
            setSelectedDistrict("");
            setSelectedMarket("");
            setSelectedCommodity("");
            setSearchQuery("");
          }}
        />
      ) : (
        <>
          {topComparisonItems.length > 0 && (
            <ChartCard
              title="मंडी भाव तुलना"
              subtitle="चयनित मंडियों में प्रमुख फसलों का मोडल भाव (₹ प्रति क्विंटल)"
              action={<TrendingUp size={20} color="#237A45" />}
            >
              <BarChartList
                items={topComparisonItems}
                formatValue={(v) => `₹${v.toLocaleString("en-IN")}`}
              />
            </ChartCard>
          )}

          <section className="fw-card">
            <div className="fw-card-header">
              <div>
                <h2 className="fw-card-title">आज के मंडी भाव</h2>
                <p className="fw-card-subtitle">दिखाए गए रिकॉर्ड: {filteredPrices.length}</p>
              </div>
              <StatusBadge variant="info">{source}</StatusBadge>
            </div>
            <DataTable
              columns={columns}
              rows={filteredPrices}
              rowKey={(row, idx) => `${row.id}-${idx}`}
            />
          </section>
        </>
      )}

      <div className="mandi-disclaimer">
        <Filter size={17} />
        <p>
          <strong>स्रोत और अस्वीकरण:</strong> यह डेटा भारत सरकार के data.gov.in (AGMARKNET) से प्राप्त है। खरीद-बिक्री से पहले अपनी स्थानीय मंडी में भाव की पुष्टि अवश्य करें।
        </p>
      </div>
    </section>
  );
}

export default MandiPrices;
