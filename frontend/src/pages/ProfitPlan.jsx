import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Wheat,
  BarChart3,
  CheckCircle2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  getSettings,
} from "../services/api";
import { getAllCropConfigs } from "../services/cropConfigService";
import { calculateProfitPlan, getExpenseTemplateByCrop } from "../services/expenseService";
import { getCropRecommendations } from "../services/cropRecommendationService";
import { getUserData } from "../utils/userData";
import { formatArea, normalizeAreaUnit } from "../utils/areaUnits";
import {
  PageHeader,
  SummaryCard,
  FilterDropdown,
  DataTable,
  StatusBadge,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
  ChartCard,
  BarChartList,
} from "../components/ui";
import "./ProfitPlan.css";

const formatINR = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("en-IN");
};

function ProfitPlan() {
  const [farmerId] = useState(() => getCurrentFarmerId());
  const [userCrops, setUserCrops] = useState([]);
  const [fields, setFields] = useState([]);
  const [selectedCropId, setSelectedCropId] = useState("");
  const [areaUnit, setAreaUnit] = useState("acre");
  const [cropConfigs, setCropConfigs] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [profitData, setProfitData] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState("");

  const [cropOptions, setCropOptions] = useState([]);
  const [rotationAdvice, setRotationAdvice] = useState("");
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState("");

  const loadBaseData = useCallback(async () => {
    if (!farmerId) {
      setError("किसान प्रोफाइल उपलब्ध नहीं है।");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const [cropsResponse, fieldsResponse, configsResponse, settingsResponse] = await Promise.all([
        getCropsByFarmerId(farmerId),
        getFieldsByFarmerId(farmerId),
        getAllCropConfigs(),
        getSettings().catch(() => null),
      ]);

      const fetchedCrops = cropsResponse.data || [];
      const fetchedFields = fieldsResponse.data || [];
      setUserCrops(fetchedCrops);
      setFields(fetchedFields);
      setCropConfigs(configsResponse || {});

      if (settingsResponse?.success && settingsResponse?.data?.preferences?.areaUnit) {
        setAreaUnit(normalizeAreaUnit(settingsResponse.data.preferences.areaUnit));
      }

      const userData = getUserData();
      const preferred =
        fetchedCrops.find((c) => String(c._id) === String(userData?.currentCropId)) ||
        fetchedCrops.find((c) => c.status === "active") ||
        fetchedCrops[0] ||
        null;
      setSelectedCropId((prev) => {
        if (prev && fetchedCrops.some((c) => String(c._id) === String(prev))) return prev;
        return preferred ? String(preferred._id) : "";
      });
    } catch (fetchError) {
      setError(fetchError.message || "लाभ योजना डेटा लोड नहीं हो सका।");
    } finally {
      setLoading(false);
    }
  }, [farmerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadBaseData();
    }, 0);
    const onSettingsUpdated = (e) => {
      const nextUnit = e?.detail?.preferences?.areaUnit;
      if (nextUnit) setAreaUnit(normalizeAreaUnit(nextUnit));
    };
    window.addEventListener("farmwise:settings-updated", onSettingsUpdated);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("farmwise:settings-updated", onSettingsUpdated);
    };
  }, [loadBaseData]);

  const currentCrop = useMemo(
    () => userCrops.find((crop) => String(crop._id) === String(selectedCropId)) || null,
    [userCrops, selectedCropId]
  );

  const currentField = useMemo(() => {
    if (!currentCrop) return null;
    return fields.find((f) => String(f._id) === String(currentCrop.fieldId)) || null;
  }, [currentCrop, fields]);

  const loadCropProfitAndComparison = useCallback(async () => {
    if (!currentCrop) {
      setProfitData(null);
      setCropOptions([]);
      return;
    }

    setCalcLoading(true);
    setCalcError("");
    setComparisonLoading(true);
    setComparisonError("");

    const cfg = cropConfigs[currentCrop.crop] || cropConfigs.default || null;

    try {
      const template = await getExpenseTemplateByCrop(currentCrop.crop);
      const safeTemplate = Array.isArray(template) ? template : [];

      if (!cfg) {
        setProfitData(null);
      } else {
        const result = await calculateProfitPlan(
          currentCrop.crop,
          currentCrop.area || 0,
          cfg.yieldPerAcre,
          cfg.pricePerQuintal,
          safeTemplate
        );
        setProfitData(result);
      }
    } catch (err) {
      setCalcError(err.message || "लागत और लाभ की गणना नहीं हो सकी।");
      setProfitData(null);
    } finally {
      setCalcLoading(false);
    }

    try {
      const recData = await getCropRecommendations(
        currentCrop.crop,
        currentField?.location || undefined,
        currentField?.soilType || undefined,
        currentCrop.area || undefined
      );

      const recommendations = recData?.recommendations || [];
      setRotationAdvice(recData?.rotationAdvice || "");

      const areaAcres = Number(currentCrop.area || 1);
      const rows = recommendations.map((item) => {
        const totalCost = Math.round(Number(item.expectedCost || 0) * areaAcres);
        const totalIncome = Math.round(Number(item.expectedYield || 0) * Number(item.expectedPrice || 0) * areaAcres);
        const totalProfit = totalIncome - totalCost;
        const margin = totalIncome > 0 ? Math.round((totalProfit / totalIncome) * 100) : 0;
        return {
          name: item.name,
          costValue: totalCost,
          incomeValue: totalIncome,
          profitValue: totalProfit,
          cost: `₹${formatINR(totalCost)}`,
          income: `₹${formatINR(totalIncome)}`,
          profit: `₹${formatINR(totalProfit)}`,
          margin: `${margin}%`,
          recommended: false,
        };
      });

      if (rows.length > 0) {
        let bestIdx = 0;
        for (let i = 1; i < rows.length; i++) {
          if (rows[i].profitValue > rows[bestIdx].profitValue) bestIdx = i;
        }
        rows[bestIdx].recommended = true;
      }

      setCropOptions(rows);
    } catch (err) {
      setComparisonError(err.message || "अगली फसल की तुलना लोड नहीं हो सकी।");
      setCropOptions([]);
    } finally {
      setComparisonLoading(false);
    }
  }, [currentCrop, currentField, cropConfigs]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCropProfitAndComparison();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCropProfitAndComparison]);

  const displayExpenses = (profitData?.breakdown || []).filter((item) => item.category !== "income");
  const totalCostNum = Number(profitData?.totalExpense ?? 0);
  const totalIncomeNum = Number(profitData?.totalRevenue ?? 0);
  const netProfitNum = Number(profitData?.netProfit ?? 0);
  const barBase = totalCostNum + Math.max(0, netProfitNum);
  const costBarPct = barBase > 0 ? Math.round((totalCostNum / barBase) * 100) : 50;
  const profitBarPct = barBase > 0 ? 100 - costBarPct : 50;

  const comparisonColumns = [
    {
      key: "name",
      label: "फसल",
      render: (row) => (
        <div className="profit-comp-name">
          <strong>{row.name}</strong>
          {row.recommended && <StatusBadge variant="success">बेहतर विकल्प</StatusBadge>}
        </div>
      ),
    },
    { key: "cost", label: "अनुमानित लागत" },
    { key: "income", label: "अनुमानित आमदनी" },
    {
      key: "profit",
      label: "शुद्ध लाभ",
      render: (row) => <strong className="profit-pos">{row.profit}</strong>,
    },
    { key: "margin", label: "मार्जिन" },
  ];

  return (
    <section className="fw-page profit-page-v2">
      <PageHeader
        eyebrow="वित्तीय विश्लेषण"
        title="लाभ योजना"
        subtitle="फसल की लागत, अनुमानित आमदनी, ब्रेक-ईवन भाव और अगली फसल की तुलना।"
        actions={
          userCrops.length > 0 && (
            <FilterDropdown
              icon={Wheat}
              value={selectedCropId}
              onChange={setSelectedCropId}
              options={userCrops.map((crop) => {
                const f = fields.find((item) => String(item._id) === String(crop.fieldId));
                return {
                  value: crop._id,
                  label: `${crop.crop} • ${f?.name || "खेत"} (${formatArea(crop.area, areaUnit)})`,
                };
              })}
              ariaLabel="फसल चुनें"
            />
          )
        }
      />

      {error && <ErrorState message={error} onRetry={loadBaseData} />}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : !currentCrop ? (
        <EmptyState
          icon={Wheat}
          title="लाभ योजना देखने के लिए फसल जोड़ें"
          description="जब आप अपने खेत में कोई फसल जोड़ेंगे, तो यहाँ उसकी लागत, आय और शुद्ध लाभ का पूरा विश्लेषण दिखाई देगा।"
        />
      ) : (
        <>
          {calcError && <ErrorState inline message={calcError} onRetry={loadCropProfitAndComparison} />}

          <div className="fw-grid-3">
            <SummaryCard
              icon={IndianRupee}
              label="कुल अनुमानित लागत"
              value={`₹${formatINR(totalCostNum)}`}
              hint={`₹${formatINR(profitData?.totalExpensePerAcre ?? 0)} / एकड़`}
              tone="amber"
            />
            <SummaryCard
              icon={TrendingUp}
              label="अनुमानित आमदनी"
              value={`₹${formatINR(totalIncomeNum)}`}
              hint={`${Number(profitData?.totalYield ?? 0).toFixed(1)} क्विंटल उत्पादन`}
              tone="green"
            />
            <SummaryCard
              icon={BarChart3}
              label="अनुमानित शुद्ध लाभ"
              value={`₹${formatINR(netProfitNum)}`}
              hint={`${profitData?.profitMargin ?? 0}% लाभ मार्जिन`}
              tone="dark"
              highlight
            />
          </div>

          <div className="fw-grid-2">
            <ChartCard
              title="खर्च का विवरण"
              subtitle={`${formatArea(currentCrop.area, areaUnit)} ${currentCrop.crop} की श्रेणी-वार लागत`}
            >
              {calcLoading ? (
                <LoadingSkeleton count={2} variant="table" />
              ) : displayExpenses.length === 0 ? (
                <p className="profit-muted">खर्च विवरण उपलब्ध नहीं है।</p>
              ) : (
                <>
                  <BarChartList
                    items={displayExpenses.map((e, i) => ({
                      key: e.name || i,
                      label: e.name,
                      value: e.amount,
                    }))}
                    formatValue={(val) => `₹${formatINR(val)}`}
                  />
                  <div className="profit-total-line">
                    <span>कुल लागत</span>
                    <strong>₹{formatINR(totalCostNum)}</strong>
                  </div>
                </>
              )}
            </ChartCard>

            <section className="fw-card profit-rev-card">
              <div className="fw-card-header">
                <div>
                  <h2 className="fw-card-title">आमदनी और ब्रेक-ईवन विश्लेषण</h2>
                  <p className="fw-card-subtitle">फसल कॉन्फ़िग व मानक मंडी भाव के आधार पर</p>
                </div>
                <TrendingUp size={20} color="#237A45" />
              </div>

              <div className="profit-rev-hero">
                <span>अनुमानित कुल बिक्री</span>
                <strong>₹{formatINR(totalIncomeNum)}</strong>
              </div>

              <div className="profit-rev-metrics">
                <div>
                  <span>कुल उत्पादन</span>
                  <strong>{Number(profitData?.totalYield ?? 0).toFixed(1)} क्विंटल</strong>
                </div>
                <div>
                  <span>अपेक्षित भाव</span>
                  <strong>₹{formatINR(profitData?.pricePerQuintal ?? 0)} / क्विंटल</strong>
                </div>
                <div>
                  <span>Break-even भाव</span>
                  <strong>₹{formatINR(profitData?.breakEvenPrice ?? 0)} / क्विंटल</strong>
                </div>
              </div>

              <div className="profit-ratio-wrap">
                <div className="profit-ratio-labels">
                  <span>लागत ({costBarPct}%)</span>
                  <span>लाभ ({profitBarPct}%)</span>
                </div>
                <div className="profit-ratio-bar">
                  <div className="cost-fill" style={{ width: `${costBarPct}%` }} />
                  <div className="profit-fill" style={{ width: `${profitBarPct}%` }} />
                </div>
              </div>

              <div className="profit-callout">
                <CheckCircle2 size={18} />
                <span>
                  {netProfitNum >= 0
                    ? "वर्तमान अनुमान के अनुसार यह फसल लाभदायक रहने की संभावना है।"
                    : "वर्तमान अनुमान में लागत अधिक है; सिंचाई व खाद खर्च की समीक्षा करें।"}
                </span>
              </div>
            </section>
          </div>

          <section className="fw-card">
            <div className="fw-card-header">
              <div>
                <h2 className="fw-card-title">अगली फसल के विकल्प</h2>
                <p className="fw-card-subtitle">
                  {rotationAdvice || "फसल चक्र, मिट्टी और अनुमानित लाभ के आधार पर तुलना"}
                </p>
              </div>
              <BarChart3 size={20} color="#237A45" />
            </div>

            {comparisonError && <ErrorState inline message={comparisonError} onRetry={loadCropProfitAndComparison} />}

            {comparisonLoading ? (
              <LoadingSkeleton count={3} variant="table" />
            ) : cropOptions.length === 0 ? (
              <p className="profit-muted">वर्तमान फसल व मौसम के लिए तुलना विकल्प उपलब्ध नहीं हैं।</p>
            ) : (
              <DataTable columns={comparisonColumns} rows={cropOptions} rowKey="name" />
            )}
          </section>

          <div className="profit-disclaimer">
            <TrendingDown size={18} />
            <p>
              <strong>ध्यान दें:</strong> यह लाभ अनुमानित है। वास्तविक लाभ मंडी भाव, मौसम, उत्पादन गुणवत्ता और वास्तविक लागत के अनुसार बदल सकता है।
            </p>
          </div>
        </>
      )}
    </section>
  );
}

export default ProfitPlan;
