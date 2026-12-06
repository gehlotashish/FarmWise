import {
  Sprout,
  CalendarDays,
  MapPin,
  CheckCircle2,
  Clock3,
  Plus,
  Pencil,
  Trash2,
  Layers,
  HeartPulse,
  Sparkles,
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createCrop,
  deleteCrop,
  getCropsByFarmerId,
  getCurrentFarmerId,
  getFieldsByFarmerId,
  updateCrop,
  getSettings,
} from "../services/api";
import { getAllCropConfigs } from "../services/cropConfigService";
import { getCropRecommendations } from "../services/cropRecommendationService";
import { getCropPreferences } from "../utils/userData";
import { getCropThumbnail } from "../components/dashboard/cropAssets";
import {
  convertAreaFromAcres,
  convertAreaToAcres,
  formatArea,
  getAreaUnitLabel,
  normalizeAreaUnit,
} from "../utils/areaUnits";
import {
  PageHeader,
  SummaryCard,
  SearchBar,
  FilterDropdown,
  StatusBadge,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
  FormModal,
  ConfirmationModal,
  DatePicker,
} from "../components/ui";
import "./MyCrops.css";

const EMPTY_FORM = {
  crop: "",
  fieldId: "",
  area: "",
  sowingDate: "",
  status: "active",
};

const parseLocalDate = (dateString) => {
  if (!dateString) return null;
  const [year, month, day] = String(dateString).slice(0, 10).split("-").map(Number);
  const d = new Date(year, month - 1, day);
  if (!year || !month || !day || Number.isNaN(d.getTime()) || d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
};

const getCropAge = (sowingDate) => {
  const sowing = parseLocalDate(sowingDate);
  if (!sowing) return null;
  const today = new Date();
  sowing.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - sowing.getTime()) / 86400000);
};

const formatDateHi = (dateString) => {
  const date = parseLocalDate(dateString) || (dateString ? new Date(dateString) : null);
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("hi-IN", { day: "2-digit", month: "short", year: "numeric" });
};

function MyCrops() {
  const location = useLocation();
  const farmerId = getCurrentFarmerId();

  const [fields, setFields] = useState([]);
  const [crops, setCrops] = useState([]);
  const [cropConfigs, setCropConfigs] = useState({});
  const [areaUnit, setAreaUnit] = useState("acre");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fieldFilter, setFieldFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCropId, setEditingCropId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [rotationRec, setRotationRec] = useState(null);

  const loadData = useCallback(async () => {
    if (!farmerId) {
      setError("आपका किसान प्रोफाइल उपलब्ध नहीं है।");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [fieldRes, cropRes, configRes, settingsRes] = await Promise.all([
        getFieldsByFarmerId(farmerId),
        getCropsByFarmerId(farmerId),
        getAllCropConfigs().catch(() => ({})),
        getSettings().catch(() => null),
      ]);
      setFields(fieldRes.data || []);
      setCrops(cropRes.data || []);
      setCropConfigs(configRes || {});
      if (settingsRes?.success && settingsRes?.data?.preferences?.areaUnit) {
        setAreaUnit(normalizeAreaUnit(settingsRes.data.preferences.areaUnit));
      }
    } catch (err) {
      setError(err.message || "फसलों की जानकारी लोड नहीं हो सकी।");
    } finally {
      setLoading(false);
    }
  }, [farmerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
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
  }, [loadData, location.key]);

  // Fetch rotation recommendations for primary active crop
  useEffect(() => {
    const primary = crops.find((c) => c.status === "active") || crops[0];
    if (!primary) {
      Promise.resolve().then(() => setRotationRec(null));
      return;
    }
    let active = true;
    const field = fields.find((f) => String(f._id) === String(primary.fieldId));
    getCropRecommendations(primary.crop, field?.location, field?.soilType, primary.area)
      .then((res) => {
        if (active) setRotationRec(res || null);
      })
      .catch(() => {
        if (active) setRotationRec(null);
      });
    return () => {
      active = false;
    };
  }, [crops, fields]);

  const cropOptions = useMemo(() => {
    const fromConfigs = Object.keys(cropConfigs).filter((k) => k !== "default");
    return [...new Set([...getCropPreferences(), ...crops.map((c) => c.crop), ...fromConfigs])].filter(Boolean);
  }, [cropConfigs, crops]);

  const getCropConfig = (cropName) => cropConfigs[cropName] || cropConfigs.default || null;

  const getCropStage = (cropName, cropAge) => {
    if (cropAge === null) return "अवस्था उपलब्ध नहीं";
    if (cropAge < 0) return "आगामी बुवाई";
    const config = getCropConfig(cropName);
    if (!config?.stages) return "अवस्था उपलब्ध नहीं";
    const stage = config.stages.find(
      (s) => (s.maxDay !== undefined && cropAge >= s.minDay && cropAge <= s.maxDay) || (s.maxDay === undefined && cropAge >= s.minDay)
    );
    return stage ? stage.stage : "अवस्था उपलब्ध नहीं";
  };

  const getCropProgress = (cropName, cropAge) => {
    if (cropAge === null || cropAge <= 0) return 0;
    const config = getCropConfig(cropName);
    const avg = config?.duration?.average || config?.duration?.avg;
    if (!avg) return 0;
    return Math.min(100, Math.max(0, Math.round((cropAge / avg) * 100)));
  };

  const getEstimatedHarvestRange = (sowingDate, cropName) => {
    const cropAge = getCropAge(sowingDate);
    const sowing = parseLocalDate(sowingDate);
    if (!sowing || cropAge === null) return "कॉन्फ़िग उपलब्ध नहीं";
    const config = getCropConfig(cropName);
    if (!config?.duration?.min || !config?.duration?.max) return "कॉन्फ़िग उपलब्ध नहीं";
    const minDate = new Date(sowing);
    minDate.setDate(minDate.getDate() + config.duration.min);
    const maxDate = new Date(sowing);
    maxDate.setDate(maxDate.getDate() + config.duration.max);
    return `${formatDateHi(minDate.toISOString())} – ${formatDateHi(maxDate.toISOString())}`;
  };

  const getFieldName = useCallback(
    (fieldId) => fields.find((f) => String(f._id) === String(fieldId))?.name || "अज्ञात खेत",
    [fields]
  );

  const activeCrops = useMemo(() => crops.filter((c) => c.status === "active"), [crops]);
  const completedCrops = useMemo(() => crops.filter((c) => c.status === "completed"), [crops]);
  const totalSownAcres = useMemo(
    () => activeCrops.reduce((sum, c) => sum + Number(c.area || 0), 0),
    [activeCrops]
  );

  const filteredCrops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return crops.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (fieldFilter && String(c.fieldId) !== String(fieldFilter)) return false;
      if (q) {
        const fieldName = getFieldName(c.fieldId).toLowerCase();
        return String(c.crop || "").toLowerCase().includes(q) || fieldName.includes(q);
      }
      return true;
    });
  }, [crops, statusFilter, fieldFilter, searchQuery, getFieldName]);

  const openAddModal = () => {
    setEditingCropId(null);
    setModalError("");
    setFormData(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (crop) => {
    setEditingCropId(crop._id);
    setModalError("");
    const converted = convertAreaFromAcres(crop.area || 0, areaUnit);
    setFormData({
      crop: crop.crop || "",
      fieldId: String(crop.fieldId || ""),
      area: converted ? String(Number(converted.toFixed(2))) : "",
      sowingDate: crop.sowingDate ? String(crop.sowingDate).slice(0, 10) : "",
      status: crop.status || "active",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingCropId(null);
    setModalError("");
    setFormData(EMPTY_FORM);
  };

  const getRemainingFieldAcres = (fieldId, excludeCropId = null) => {
    const field = fields.find((f) => String(f._id) === String(fieldId));
    if (!field) return { field: null, used: 0, remaining: 0 };
    const used = crops.reduce((sum, c) => {
      if (String(c.fieldId) === String(fieldId) && c.status === "active" && c._id !== excludeCropId) {
        return sum + Number(c.area || 0);
      }
      return sum;
    }, 0);
    return { field, used, remaining: Math.max(0, Number(field.area || 0) - used) };
  };

  const handleSaveCrop = async () => {
    if (saving) return;
    if (!formData.crop.trim() || !formData.fieldId || !formData.area || !formData.sowingDate) {
      setModalError("कृपया फसल, खेत, क्षेत्रफल और बुवाई की तारीख भरें।");
      return;
    }
    const inputArea = Number(formData.area);
    if (!Number.isFinite(inputArea) || inputArea <= 0) {
      setModalError("क्षेत्रफल 0 से अधिक होना चाहिए।");
      return;
    }

    const areaInAcres = Number(convertAreaToAcres(inputArea, areaUnit).toFixed(4));
    const { field, remaining } = getRemainingFieldAcres(formData.fieldId, editingCropId);
    if (!field) {
      setModalError("चयनित खेत नहीं मिला।");
      return;
    }
    if (formData.status === "active" && areaInAcres > remaining + 1e-4) {
      setModalError(`इस खेत में केवल ${formatArea(remaining, areaUnit)} शेष है। कृपया इससे कम दर्ज करें।`);
      return;
    }

    setSaving(true);
    setModalError("");
    try {
      const payload = {
        fieldId: formData.fieldId,
        crop: formData.crop.trim(),
        area: areaInAcres,
        sowingDate: formData.sowingDate,
        status: formData.status,
      };
      if (editingCropId) {
        await updateCrop(editingCropId, payload);
      } else {
        await createCrop(payload);
      }
      closeModal();
      await loadData();
    } catch (err) {
      setModalError(err.message || "फसल सेव नहीं हो सकी।");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteCrop(deleteTarget._id);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err.message || "फसल हटाई नहीं जा सकी।");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="fw-page crops-page">
      <PageHeader
        eyebrow="फसल प्रबंधन"
        title="मेरी फसल"
        subtitle="खेतों में लगी सक्रिय व कटी फसलों की अवस्था, उम्र और उत्पादन निगरानी।"
        actions={
          <button type="button" className="fw-btn fw-btn-primary" onClick={openAddModal}>
            <Plus size={18} />
            नई फसल जोड़ें
          </button>
        }
      />

      {/* SUMMARY */}
      <div className="fw-grid-4">
        <SummaryCard icon={Sprout} label="कुल फसलें" value={String(crops.length)} tone="green" />
        <SummaryCard icon={Layers} label="सक्रिय फसलें" value={String(activeCrops.length)} tone="dark" highlight />
        <SummaryCard icon={MapPin} label="सक्रिय बुवाई क्षेत्र" value={formatArea(totalSownAcres, areaUnit)} tone="green" />
        <SummaryCard icon={CheckCircle2} label="काटी गई फसलें" value={String(completedCrops.length)} tone="amber" />
      </div>

      {/* TOOLBAR */}
      <div className="fw-toolbar">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="फसल या खेत के नाम से खोजें..."
        />
        <FilterDropdown
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: "सभी स्थिति" },
            { value: "active", label: "सक्रिय" },
            { value: "completed", label: "काटी गई" },
          ]}
          ariaLabel="स्थिति फ़िल्टर"
        />
        <FilterDropdown
          icon={MapPin}
          value={fieldFilter}
          onChange={setFieldFilter}
          placeholder="सभी खेत"
          options={fields.map((f) => ({ value: f._id, label: f.name }))}
          ariaLabel="खेत फ़िल्टर"
        />
      </div>

      {error && <ErrorState inline message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : crops.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title="अभी कोई फसल नहीं जोड़ी गई"
          description="अपने खेत में लगी फसल की जानकारी जोड़ें ताकि FarmWise आपको कार्य कैलेंडर, मौसम और लाभ की सही सलाह दे सके।"
          actionLabel="पहली फसल जोड़ें"
          onAction={openAddModal}
        />
      ) : filteredCrops.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title="खोज के अनुसार कोई फसल नहीं मिली"
          description="कृपया खोज शब्द या फ़िल्टर बदलकर पुनः देखें।"
        />
      ) : (
        <div className="crops-grid">
          {filteredCrops.map((crop) => {
            const age = getCropAge(crop.sowingDate);
            const isUpcoming = age !== null && age < 0;
            const stage = getCropStage(crop.crop, age);
            const progress = crop.status === "completed" ? 100 : isUpcoming ? 0 : getCropProgress(crop.crop, age);
            const harvestRange = getEstimatedHarvestRange(crop.sowingDate, crop.crop);
            const healthLabel =
              crop.status === "completed"
                ? "कटाई पूर्ण"
                : isUpcoming
                  ? "बुवाई की तैयारी"
                  : progress >= 85
                    ? "कटाई के करीब"
                    : "स्वस्थ विकास";

            return (
              <article key={crop._id} className="fw-card crop-card-v2">
                <div className="crop-card-head">
                  <div className="crop-identity">
                    <img src={getCropThumbnail(crop.crop)} alt={crop.crop} className="crop-thumb-v2" />
                    <div>
                      <h3>{crop.crop}</h3>
                      <span className="crop-field-sub">
                        <MapPin size={13} /> {getFieldName(crop.fieldId)}
                      </span>
                    </div>
                  </div>

                  <div className="crop-head-actions">
                    <StatusBadge variant={crop.status === "active" ? "success" : "neutral"}>
                      {crop.status === "active" ? "सक्रिय" : "काटी गई"}
                    </StatusBadge>
                    <button
                      type="button"
                      className="fw-icon-btn"
                      onClick={() => openEditModal(crop)}
                      aria-label="फसल संपादित करें"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="fw-icon-btn danger"
                      onClick={() => setDeleteTarget(crop)}
                      aria-label="फसल हटाएँ"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="crop-meta-grid">
                  <div className="crop-meta-box">
                    <span>क्षेत्रफल</span>
                    <strong>{formatArea(crop.area, areaUnit)}</strong>
                  </div>
                  <div className="crop-meta-box">
                    <span>बुवाई तारीख</span>
                    <strong>{formatDateHi(crop.sowingDate)}</strong>
                  </div>
                  <div className="crop-meta-box">
                    <span>फसल की उम्र</span>
                    <strong>
                      <Clock3 size={13} /> {age === null ? "—" : isUpcoming ? "आगामी" : `${age} दिन`}
                    </strong>
                  </div>
                  <div className="crop-meta-box">
                    <span>फसल स्वास्थ्य</span>
                    <strong>
                      <HeartPulse size={13} color="#237A45" /> {healthLabel}
                    </strong>
                  </div>
                </div>

                <div className="crop-progress-block">
                  <div className="crop-progress-head">
                    <span>
                      विकास चरण: <strong>{stage}</strong>
                    </span>
                    <b>{progress}%</b>
                  </div>
                  <div className="crop-progress-bar">
                    <div className="crop-progress-fill" style={{ width: `${progress}%` }} />
                  </div>
                </div>

                <div className="crop-harvest-row">
                  <CalendarDays size={15} />
                  <span>अनुमानित कटाई अवधि:</span>
                  <strong>{harvestRange}</strong>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ROTATION RECOMMENDATION */}
      {rotationRec && (
        <section className="fw-card crop-rotation-card">
          <div className="crop-rotation-head">
            <div className="crop-rotation-icon">
              <Sparkles size={20} />
            </div>
            <div>
              <h3>अगली फसल सुझाव ({rotationRec.currentCrop} के बाद)</h3>
              <p>{rotationRec.rotationAdvice}</p>
            </div>
          </div>
          {rotationRec.recommendations?.length > 0 && (
            <div className="crop-rotation-chips">
              {rotationRec.recommendations.slice(0, 4).map((rec) => (
                <StatusBadge key={rec.name} variant="success">
                  {rec.name} • ₹{Math.round(Number(rec.expectedPrice || 0)).toLocaleString("en-IN")}/क्विंटल
                </StatusBadge>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ADD / EDIT MODAL */}
      <FormModal
        open={modalOpen}
        title={editingCropId ? "फसल संपादित करें" : "नई फसल जोड़ें"}
        subtitle="अपने खेत में लगी फसल का सही विवरण दर्ज करें।"
        onClose={closeModal}
        onSubmit={handleSaveCrop}
        submitLabel={editingCropId ? "बदलाव सेव करें" : "फसल सेव करें"}
        saving={saving}
        error={modalError}
      >
        <div className="fw-field">
          <label htmlFor="crop-name">फसल चुनें</label>
          <select
            id="crop-name"
            className="fw-select"
            value={formData.crop}
            onChange={(e) => setFormData((prev) => ({ ...prev, crop: e.target.value }))}
          >
            <option value="">फसल चुनें</option>
            {cropOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="fw-field">
          <label htmlFor="crop-field">खेत चुनें</label>
          <select
            id="crop-field"
            className="fw-select"
            value={formData.fieldId}
            onChange={(e) => setFormData((prev) => ({ ...prev, fieldId: e.target.value }))}
          >
            <option value="">खेत चुनें</option>
            {fields.map((f) => {
              const { remaining } = getRemainingFieldAcres(f._id, editingCropId);
              return (
                <option key={f._id} value={f._id}>
                  {f.name} ({remaining > 0 ? `${formatArea(remaining, areaUnit)} शेष` : "पूर्ण उपयोग"})
                </option>
              );
            })}
          </select>
        </div>

        <div className="fw-form-row">
          <div className="fw-field">
            <label htmlFor="crop-area">क्षेत्रफल ({getAreaUnitLabel(areaUnit)})</label>
            <div className="fw-input-addon">
              <input
                id="crop-area"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                placeholder="जैसे: 2.5"
                value={formData.area}
                onChange={(e) => setFormData((prev) => ({ ...prev, area: e.target.value }))}
              />
              <span>{getAreaUnitLabel(areaUnit)}</span>
            </div>
          </div>

          <DatePicker
            id="crop-sowing"
            label="बुवाई की तारीख"
            value={formData.sowingDate}
            onChange={(val) => setFormData((prev) => ({ ...prev, sowingDate: val }))}
          />
        </div>

        {formData.fieldId && (() => {
          const { field, used, remaining } = getRemainingFieldAcres(formData.fieldId, editingCropId);
          if (!field) return null;
          return (
            <div className="crop-field-capacity">
              <span>कुल: <strong>{formatArea(field.area, areaUnit)}</strong></span>
              <span>उपयोग: <strong>{formatArea(used, areaUnit)}</strong></span>
              <span>शेष: <strong>{formatArea(remaining, areaUnit)}</strong></span>
            </div>
          );
        })()}

        <div className="fw-field">
          <label htmlFor="crop-status">स्थिति</label>
          <select
            id="crop-status"
            className="fw-select"
            value={formData.status}
            onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value }))}
          >
            <option value="active">सक्रिय</option>
            <option value="completed">कटाई की गई</option>
          </select>
        </div>
      </FormModal>

      {/* DELETE CONFIRMATION */}
      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="फसल हटाएँ?"
        message={deleteTarget ? `क्या आप "${deleteTarget.crop}" फसल का रिकॉर्ड हटाना चाहते हैं? इससे जुड़े पूर्ण कार्य रिकॉर्ड भी हट जाएंगे।` : ""}
        confirmLabel="हाँ, हटाएँ"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default MyCrops;
