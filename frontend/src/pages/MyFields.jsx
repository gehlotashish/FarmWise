import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  MapPin,
  Sprout,
  Pencil,
  Trash2,
  Droplets,
  Layers,
  LandPlot,
} from "lucide-react";
import {
  createField,
  deleteField,
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  updateField,
  getSettings,
} from "../services/api";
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
  ChartCard,
  BarChartList,
} from "../components/ui";
import "./MyFields.css";

const EMPTY_FIELD_FORM = {
  name: "",
  area: "",
  location: "",
  soilType: "",
  irrigationSource: "",
};

function MyFields() {
  const location = useLocation();
  const farmerId = getCurrentFarmerId();

  const [fields, setFields] = useState([]);
  const [crops, setCrops] = useState([]);
  const [areaUnit, setAreaUnit] = useState("acre");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [soilFilter, setSoilFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FIELD_FORM);
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!farmerId) {
      setError("आपका किसान प्रोफाइल उपलब्ध नहीं है।");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [fieldRes, cropRes, settingsRes] = await Promise.all([
        getFieldsByFarmerId(farmerId),
        getCropsByFarmerId(farmerId),
        getSettings().catch(() => null),
      ]);
      setFields(fieldRes.data || []);
      setCrops(cropRes.data || []);
      if (settingsRes?.success && settingsRes?.data?.preferences?.areaUnit) {
        setAreaUnit(normalizeAreaUnit(settingsRes.data.preferences.areaUnit));
      }
    } catch (err) {
      setError(err.message || "खेतों की जानकारी लोड नहीं हो सकी।");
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

  const getCropsForField = useCallback(
    (fieldId) => crops.filter((c) => String(c.fieldId) === String(fieldId)),
    [crops]
  );

  const getUsedAcres = useCallback(
    (fieldId) =>
      crops
        .filter((c) => String(c.fieldId) === String(fieldId) && c.status === "active")
        .reduce((sum, c) => sum + Number(c.area || 0), 0),
    [crops]
  );

  const totalAcres = useMemo(
    () => fields.reduce((sum, f) => sum + Number(f.area || 0), 0),
    [fields]
  );

  const totalUsedAcres = useMemo(
    () => fields.reduce((sum, f) => sum + getUsedAcres(f._id), 0),
    [fields, getUsedAcres]
  );

  const soilOptions = useMemo(() => {
    const set = new Set();
    fields.forEach((f) => {
      if (f.soilType?.trim()) set.add(f.soilType.trim());
    });
    return Array.from(set).sort();
  }, [fields]);

  const filteredFields = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fields.filter((f) => {
      if (soilFilter && f.soilType !== soilFilter) return false;
      if (q) {
        return (
          String(f.name || "").toLowerCase().includes(q) ||
          String(f.location || "").toLowerCase().includes(q) ||
          String(f.soilType || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [fields, soilFilter, searchQuery]);

  const openAddModal = () => {
    setEditingId(null);
    setModalError("");
    setFormData(EMPTY_FIELD_FORM);
    setModalOpen(true);
  };

  const openEditModal = (field) => {
    setEditingId(field._id);
    setModalError("");
    const converted = convertAreaFromAcres(field.area || 0, areaUnit);
    setFormData({
      name: field.name || "",
      area: converted ? String(Number(converted.toFixed(2))) : "",
      location: field.location || "",
      soilType: field.soilType || "",
      irrigationSource: field.irrigationSource || "",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setModalError("");
    setFormData(EMPTY_FIELD_FORM);
  };

  const handleSubmit = async () => {
    if (saving) return;
    const numericInput = Number(formData.area);
    if (!formData.name.trim() || !formData.location.trim() || !Number.isFinite(numericInput) || numericInput <= 0) {
      setModalError("कृपया खेत का नाम, स्थान और 0 से अधिक क्षेत्रफल भरें।");
      return;
    }

    setSaving(true);
    setModalError("");
    try {
      const payload = {
        name: formData.name.trim(),
        area: Number(convertAreaToAcres(numericInput, areaUnit).toFixed(4)),
        location: formData.location.trim(),
        soilType: formData.soilType.trim(),
        irrigationSource: formData.irrigationSource.trim(),
      };
      if (editingId) {
        await updateField(editingId, payload);
      } else {
        await createField(payload);
      }
      closeModal();
      await loadData();
    } catch (err) {
      setModalError(err.message || "खेत सेव नहीं हो सका।");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteField(deleteTarget._id);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err.message || "खेत हटाया नहीं जा सका।");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="fw-page fields-page">
      <PageHeader
        eyebrow="भूमि प्रबंधन"
        title="मेरे खेत"
        subtitle="अपने सभी खेतों, मिट्टी, सिंचाई और फसल आवंटन का पूरा विवरण।"
        actions={
          <button type="button" className="fw-btn fw-btn-primary" onClick={openAddModal}>
            <Plus size={18} />
            नया खेत जोड़ें
          </button>
        }
      />

      <div className="fw-grid-4">
        <SummaryCard icon={MapPin} label="कुल खेत" value={String(fields.length)} tone="green" />
        <SummaryCard icon={LandPlot} label="कुल भूमि" value={formatArea(totalAcres, areaUnit)} tone="dark" highlight />
        <SummaryCard icon={Sprout} label="उपयोग में भूमि" value={formatArea(totalUsedAcres, areaUnit)} tone="green" />
        <SummaryCard
          icon={Layers}
          label="शेष उपलब्ध भूमि"
          value={formatArea(Math.max(0, totalAcres - totalUsedAcres), areaUnit)}
          tone="amber"
        />
      </div>

      <div className="fw-toolbar">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="खेत का नाम, स्थान या मिट्टी से खोजें..."
        />
        {soilOptions.length > 0 && (
          <FilterDropdown
            icon={Layers}
            value={soilFilter}
            onChange={setSoilFilter}
            placeholder="सभी मिट्टी प्रकार"
            options={soilOptions}
            ariaLabel="मिट्टी फ़िल्टर"
          />
        )}
      </div>

      {error && <ErrorState inline message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : fields.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="अभी कोई खेत नहीं जोड़ा गया"
          description="अपना पहला खेत जोड़ें ताकि आप फसलें आवंटित कर सकें और सटीक मौसम व लाभ की जानकारी प्राप्त कर सकें।"
          actionLabel="पहला खेत जोड़ें"
          onAction={openAddModal}
        />
      ) : filteredFields.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="खोज के अनुसार कोई खेत नहीं मिला"
          description="कृपया खोज शब्द या मिट्टी फ़िल्टर बदलें।"
        />
      ) : (
        <>
          <div className="fields-grid-v2">
            {filteredFields.map((field) => {
              const fieldCrops = getCropsForField(field._id);
              const used = getUsedAcres(field._id);
              const total = Number(field.area || 0);
              const remaining = Math.max(0, total - used);
              const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

              return (
                <article key={field._id} className="fw-card field-card-v2">
                  <div className="field-card-head">
                    <div className="field-title-group">
                      <div className="field-icon-v2">
                        <MapPin size={20} />
                      </div>
                      <div>
                        <h3>{field.name}</h3>
                        <span className="field-loc-sub">{field.location || "स्थान दर्ज नहीं"}</span>
                      </div>
                    </div>

                    <div className="field-actions-v2">
                      <button
                        type="button"
                        className="fw-icon-btn"
                        onClick={() => openEditModal(field)}
                        aria-label="खेत संपादित करें"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="fw-icon-btn danger"
                        onClick={() => setDeleteTarget(field)}
                        aria-label="खेत हटाएँ"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="field-specs">
                    <div className="field-spec-item">
                      <Layers size={15} />
                      <span>मिट्टी: <strong>{field.soilType || "दर्ज नहीं"}</strong></span>
                    </div>
                    <div className="field-spec-item">
                      <Droplets size={15} />
                      <span>सिंचाई: <strong>{field.irrigationSource || "दर्ज नहीं"}</strong></span>
                    </div>
                  </div>

                  <div className="field-utilization">
                    <div className="field-util-head">
                      <span>कुल: <strong>{formatArea(total, areaUnit)}</strong></span>
                      <span>शेष: <strong>{formatArea(remaining, areaUnit)}</strong></span>
                    </div>
                    <div className="field-util-bar">
                      <div className="field-util-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="field-crops-section">
                    <span className="field-crops-label">आवंटित फसलें</span>
                    {fieldCrops.length > 0 ? (
                      <div className="field-crops-chips">
                        {fieldCrops.map((c) => (
                          <StatusBadge key={c._id} variant={c.status === "active" ? "success" : "neutral"}>
                            {c.crop} ({formatArea(c.area, areaUnit)})
                          </StatusBadge>
                        ))}
                      </div>
                    ) : (
                      <p className="field-no-crops">अभी कोई फसल आवंटित नहीं है</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <ChartCard
            title="खेत-वार भूमि वितरण"
            subtitle={`चयनित इकाई (${getAreaUnitLabel(areaUnit)}) के अनुसार प्रत्येक खेत का क्षेत्रफल`}
          >
            <BarChartList
              items={filteredFields.map((f) => ({
                key: f._id,
                label: `${f.name} (${f.location || "स्थान नहीं"})`,
                value: convertAreaFromAcres(f.area, areaUnit),
                rawAcres: f.area,
              }))}
              formatValue={(_, item) => formatArea(item.rawAcres, areaUnit)}
            />
          </ChartCard>
        </>
      )}

      <FormModal
        open={modalOpen}
        title={editingId ? "खेत की जानकारी बदलें" : "नया खेत जोड़ें"}
        subtitle="अपने खेत का नाम, क्षेत्रफल, मिट्टी और सिंचाई जानकारी दर्ज करें।"
        onClose={closeModal}
        onSubmit={handleSubmit}
        submitLabel={editingId ? "बदलाव सेव करें" : "खेत सेव करें"}
        saving={saving}
        error={modalError}
      >
        <div className="fw-field">
          <label htmlFor="field-name">खेत का नाम</label>
          <input
            id="field-name"
            className="fw-input"
            placeholder="जैसे: उत्तरी खेत"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>

        <div className="fw-form-row">
          <div className="fw-field">
            <label htmlFor="field-area">क्षेत्रफल ({getAreaUnitLabel(areaUnit)})</label>
            <div className="fw-input-addon">
              <input
                id="field-area"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                placeholder="जैसे: 4.0"
                value={formData.area}
                onChange={(e) => setFormData((prev) => ({ ...prev, area: e.target.value }))}
              />
              <span>{getAreaUnitLabel(areaUnit)}</span>
            </div>
          </div>

          <div className="fw-field">
            <label htmlFor="field-location">गाँव / शहर</label>
            <input
              id="field-location"
              className="fw-input"
              placeholder="जैसे: इंदौर, मध्य प्रदेश"
              value={formData.location}
              onChange={(e) => setFormData((prev) => ({ ...prev, location: e.target.value }))}
            />
          </div>
        </div>

        <div className="fw-form-row">
          <div className="fw-field">
            <label htmlFor="field-soil">मिट्टी का प्रकार</label>
            <input
              id="field-soil"
              className="fw-input"
              placeholder="जैसे: काली मिट्टी / दोमट मिट्टी"
              value={formData.soilType}
              onChange={(e) => setFormData((prev) => ({ ...prev, soilType: e.target.value }))}
            />
          </div>

          <div className="fw-field">
            <label htmlFor="field-irrigation">सिंचाई का स्रोत</label>
            <input
              id="field-irrigation"
              className="fw-input"
              placeholder="जैसे: ट्यूबवेल / नहर"
              value={formData.irrigationSource}
              onChange={(e) => setFormData((prev) => ({ ...prev, irrigationSource: e.target.value }))}
            />
          </div>
        </div>
      </FormModal>

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="खेत हटाएँ?"
        message={deleteTarget ? `क्या आप "${deleteTarget.name}" खेत हटाना चाहते हैं? यदि इसमें सक्रिय फसल लगी है तो पहले उसे हटाना होगा।` : ""}
        confirmLabel="हाँ, हटाएँ"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default MyFields;
