import {
  User,
  Bell,
  MapPin,
  Ruler,
  Save,
  ShieldCheck,
  LogOut,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { getUserData, updateUserData, logout } from "../utils/userData";
import {
  getCurrentFarmerId,
  getFarmerById,
  getFieldsByFarmerId,
  updateFarmer,
  updateField,
  deleteField,
  createField,
  getSettings,
  updateNotifications,
  updateLanguage,
  updatePreferences,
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
  LoadingSkeleton,
  ErrorState,
  FormModal,
  ConfirmationModal,
  StatusBadge,
} from "../components/ui";
import "./Settings.css";

const EMPTY_FIELD_FORM = {
  name: "",
  area: "",
  location: "",
  soilType: "",
  irrigationSource: "",
};

function Settings() {
  const navigate = useNavigate();
  const farmerId = getCurrentFarmerId();
  const [activeTab, setActiveTab] = useState("profile");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    state: "",
    district: "",
    village: "",
    email: "",
  });

  const [fields, setFields] = useState([]);
  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState(null);
  const [fieldForm, setFieldForm] = useState(EMPTY_FIELD_FORM);
  const [fieldModalError, setFieldModalError] = useState("");
  const [fieldSaving, setFieldSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [notifications, setNotifications] = useState({
    weatherAlerts: true,
    cropCalendarReminders: true,
    irrigationReminders: true,
    fertilizerReminders: true,
    pestDiseaseAlerts: true,
    mandiPriceAlerts: true,
    governmentSchemeUpdates: false,
  });

  const [language, setLanguage] = useState("hindi");
  const [preferences, setPreferences] = useState({
    dateFormat: "DD-MM-YYYY",
    areaUnit: "acre",
    currency: "INR",
    theme: "system",
  });

  const showToast = (msg, isError = false) => {
    if (isError) {
      setError(msg);
      setSuccess("");
    } else {
      setSuccess(msg);
      setError("");
    }
  };

  const loadSettings = useCallback(async () => {
    if (!farmerId) {
      setError("आपका किसान प्रोफाइल उपलब्ध नहीं है।");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [settingsRes, fieldsRes, farmerRes] = await Promise.all([
        getSettings(),
        getFieldsByFarmerId(farmerId),
        getFarmerById(farmerId).catch(() => null),
      ]);

      if (settingsRes?.success && settingsRes?.data) {
        const s = settingsRes.data;
        if (s.notifications) setNotifications(s.notifications);
        if (s.language) setLanguage(s.language.language || "hindi");
        if (s.preferences) setPreferences(s.preferences);
      }
      setFields(fieldsRes?.data || []);

      const liveProfile = farmerRes?.data || getUserData()?.profile || {};
      if (farmerRes?.data) {
        updateUserData({ profile: farmerRes.data, farmerId });
      }
      setFormData({
        name: liveProfile.name || "",
        mobile: liveProfile.mobile || "",
        state: liveProfile.state || "",
        district: liveProfile.district || "",
        village: liveProfile.village || "",
        email: liveProfile.email || "",
      });
    } catch (err) {
      setError(err.message || "सेटिंग्स लोड नहीं हो सकीं।");
    } finally {
      setLoading(false);
    }
  }, [farmerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSettings();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSettings]);

  const areaUnit = normalizeAreaUnit(preferences.areaUnit);
  const totalAcres = fields.reduce((sum, f) => sum + Number(f.area || 0), 0);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!farmerId || saving) return;
    const trimmedName = formData.name.trim();
    const trimmedMobile = formData.mobile.trim();
    const trimmedState = formData.state.trim();
    const trimmedDistrict = formData.district.trim();
    const trimmedVillage = formData.village.trim();

    if (trimmedName.length < 2) {
      showToast("कृपया कम से कम 2 अक्षरों का नाम दर्ज करें।", true);
      return;
    }
    if (trimmedMobile && !/^[6-9]\d{9}$/.test(trimmedMobile)) {
      showToast("कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।", true);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        mobile: trimmedMobile,
        state: trimmedState,
        district: trimmedDistrict,
        village: trimmedVillage,
      };
      const res = await updateFarmer(farmerId, payload);
      if (res?.success) {
        const existing = getUserData()?.profile || {};
        updateUserData({ profile: { ...existing, ...(res.data || payload) } });
        showToast("प्रोफाइल जानकारी सफलतापूर्वक सेव हो गई।");
      } else {
        showToast(res?.message || "प्रोफाइल सेव नहीं हो सकी।", true);
      }
    } catch (err) {
      showToast(err.message || "प्रोफाइल सेव नहीं हो सकी।", true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotifications = async () => {
    if (!farmerId || saving) return;
    setSaving(true);
    try {
      const res = await updateNotifications(notifications);
      if (res?.success) showToast("सूचना सेटिंग्स सेव हो गईं।");
      else showToast(res?.message || "सेव नहीं हो सका।", true);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferencesAndLanguage = async () => {
    if (!farmerId || saving) return;
    setSaving(true);
    try {
      const [langRes, prefRes] = await Promise.all([
        updateLanguage(language),
        updatePreferences(preferences),
      ]);
      if (langRes?.success && prefRes?.success) {
        window.dispatchEvent(new CustomEvent("farmwise:settings-updated", { detail: prefRes.data }));
        showToast("भाषा और वरीयताएँ सफलतापूर्वक सेव हो गईं।");
      } else {
        showToast("सेटिंग्स सेव नहीं हो सकीं।", true);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  const openAddField = () => {
    setEditingFieldId(null);
    setFieldModalError("");
    setFieldForm(EMPTY_FIELD_FORM);
    setFieldModalOpen(true);
  };

  const openEditField = (field) => {
    setEditingFieldId(field._id);
    setFieldModalError("");
    const converted = convertAreaFromAcres(field.area || 0, areaUnit);
    setFieldForm({
      name: field.name || "",
      area: converted ? String(Number(converted.toFixed(2))) : "",
      location: field.location || "",
      soilType: field.soilType || "",
      irrigationSource: field.irrigationSource || "",
    });
    setFieldModalOpen(true);
  };

  const handleSaveField = async () => {
    const areaVal = Number(fieldForm.area);
    if (!fieldForm.name.trim() || !Number.isFinite(areaVal) || areaVal <= 0) {
      setFieldModalError("कृपया खेत का नाम और 0 से अधिक क्षेत्रफल भरें।");
      return;
    }
    setFieldSaving(true);
    setFieldModalError("");
    try {
      const payload = {
        name: fieldForm.name.trim(),
        area: Number(convertAreaToAcres(areaVal, areaUnit).toFixed(4)),
        location: fieldForm.location.trim(),
        soilType: fieldForm.soilType.trim(),
        irrigationSource: fieldForm.irrigationSource.trim(),
      };
      if (editingFieldId) await updateField(editingFieldId, payload);
      else await createField(payload);
      setFieldModalOpen(false);
      setEditingFieldId(null);
      setFieldForm(EMPTY_FIELD_FORM);
      const fieldsRes = await getFieldsByFarmerId(farmerId);
      setFields(fieldsRes?.data || []);
      showToast(editingFieldId ? "खेत अपडेट हो गया।" : "नया खेत जोड़ा गया।");
    } catch (err) {
      setFieldModalError(err.message || "खेत सेव नहीं हो सका।");
    } finally {
      setFieldSaving(false);
    }
  };

  const handleConfirmDeleteField = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteField(deleteTarget._id);
      setDeleteTarget(null);
      const fieldsRes = await getFieldsByFarmerId(farmerId);
      setFields(fieldsRes?.data || []);
      showToast("खेत हटा दिया गया।");
    } catch (err) {
      setDeleteTarget(null);
      showToast(err.message || "खेत हटाया नहीं जा सका।", true);
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <section className="fw-page settings-page-v2">
      <PageHeader
        eyebrow="खाता व नियंत्रण"
        title="सेटिंग्स"
        subtitle="प्रोफाइल, खेत, सूचनाएँ, भाषा और क्षेत्रफल इकाई प्रबंधित करें।"
      />

      {error && <ErrorState inline message={error} onRetry={loadSettings} />}
      {success && <p className="auth-status" role="status">{success}</p>}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : (
        <div className="settings-shell">
          <nav className="fw-card settings-nav" role="tablist">
            {[
              { id: "profile", icon: User, label: "प्रोफाइल" },
              { id: "farm", icon: MapPin, label: "मेरे खेत" },
              { id: "notifications", icon: Bell, label: "सूचनाएँ" },
              { id: "preferences", icon: Ruler, label: "भाषा व इकाई" },
              { id: "account", icon: ShieldCheck, label: "खाता" },
            ].map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                className={`settings-nav-btn ${activeTab === id ? "active" : ""}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="fw-card settings-panel">
            {activeTab === "profile" && (
              <form className="fw-form-grid" onSubmit={handleSaveProfile}>
                <div className="fw-card-header">
                  <div>
                    <h2 className="fw-card-title">प्रोफाइल जानकारी</h2>
                    <p className="fw-card-subtitle">आपका व्यक्तिगत और स्थान विवरण</p>
                  </div>
                  <StatusBadge variant="success">{formatArea(totalAcres, areaUnit)}</StatusBadge>
                </div>

                <div className="fw-form-row">
                  <div className="fw-field">
                    <label htmlFor="s-name">पूरा नाम</label>
                    <input
                      id="s-name"
                      className="fw-input"
                      value={formData.name}
                      onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                  <div className="fw-field">
                    <label htmlFor="s-mobile">मोबाइल नंबर</label>
                    <input
                      id="s-mobile"
                      className="fw-input"
                      value={formData.mobile}
                      onChange={(e) => setFormData((p) => ({ ...p, mobile: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="fw-form-row">
                  <div className="fw-field">
                    <label htmlFor="s-email">ईमेल</label>
                    <input id="s-email" className="fw-input" value={formData.email} readOnly />
                  </div>
                  <div className="fw-field">
                    <label htmlFor="s-state">राज्य</label>
                    <input
                      id="s-state"
                      className="fw-input"
                      value={formData.state}
                      onChange={(e) => setFormData((p) => ({ ...p, state: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="fw-form-row">
                  <div className="fw-field">
                    <label htmlFor="s-district">जिला</label>
                    <input
                      id="s-district"
                      className="fw-input"
                      value={formData.district}
                      onChange={(e) => setFormData((p) => ({ ...p, district: e.target.value }))}
                    />
                  </div>
                  <div className="fw-field">
                    <label htmlFor="s-village">गाँव / स्थान</label>
                    <input
                      id="s-village"
                      className="fw-input"
                      value={formData.village}
                      onChange={(e) => setFormData((p) => ({ ...p, village: e.target.value }))}
                    />
                  </div>
                </div>

                <div>
                  <button type="submit" className="fw-btn fw-btn-primary" disabled={saving}>
                    <Save size={16} />
                    {saving ? "सेव हो रहा है..." : "प्रोफाइल सेव करें"}
                  </button>
                </div>
              </form>
            )}

            {activeTab === "farm" && (
              <div className="fw-form-grid">
                <div className="fw-card-header">
                  <div>
                    <h2 className="fw-card-title">पंजीकृत खेत</h2>
                    <p className="fw-card-subtitle">कुल भूमि: {formatArea(totalAcres, areaUnit)}</p>
                  </div>
                  <button type="button" className="fw-btn fw-btn-primary" onClick={openAddField}>
                    <Plus size={16} /> नया खेत
                  </button>
                </div>

                {fields.length === 0 ? (
                  <p className="settings-muted">अभी तक कोई खेत नहीं जोड़ा गया।</p>
                ) : (
                  <div className="settings-fields-list">
                    {fields.map((f) => (
                      <div key={f._id} className="settings-field-row">
                        <div>
                          <strong>{f.name}</strong>
                          <span>
                            {formatArea(f.area, areaUnit)} • {f.location || "स्थान नहीं"}
                            {f.soilType ? ` • ${f.soilType}` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button type="button" className="fw-icon-btn" onClick={() => openEditField(f)} aria-label="संपादित करें">
                            <Pencil size={15} />
                          </button>
                          <button type="button" className="fw-icon-btn danger" onClick={() => setDeleteTarget(f)} aria-label="हटाएँ">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "notifications" && (
              <div className="fw-form-grid">
                <div className="fw-card-header">
                  <div>
                    <h2 className="fw-card-title">सूचना प्राथमिकताएँ</h2>
                    <p className="fw-card-subtitle">चुनें कि कौन-से कृषि अलर्ट दिखने चाहिए</p>
                  </div>
                </div>

                {[
                  { key: "weatherAlerts", label: "मौसम अलर्ट", desc: "बारिश और तेज़ तापमान की चेतावनी" },
                  { key: "cropCalendarReminders", label: "फसल कैलेंडर", desc: "आगामी कृषि कार्यों की याद" },
                  { key: "irrigationReminders", label: "सिंचाई अलर्ट", desc: "समय पर सिंचाई की सूचना" },
                  { key: "fertilizerReminders", label: "खाद अलर्ट", desc: "खाद डालने का सही समय" },
                  { key: "pestDiseaseAlerts", label: "कीट/रोग अलर्ट", desc: "फसल सुरक्षा चेतावनियाँ" },
                  { key: "mandiPriceAlerts", label: "मंडी भाव", desc: "प्रमुख मंडी दरों के अपडेट" },
                  { key: "governmentSchemeUpdates", label: "सरकारी योजनाएँ", desc: "नई कृषि योजनाओं की जानकारी" },
                ].map((item) => (
                  <div key={item.key} className="settings-toggle-row">
                    <div>
                      <strong>{item.label}</strong>
                      <span>{item.desc}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(notifications[item.key])}
                      onChange={() =>
                        setNotifications((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      aria-label={item.label}
                    />
                  </div>
                ))}

                <div>
                  <button type="button" className="fw-btn fw-btn-primary" onClick={handleSaveNotifications} disabled={saving}>
                    <Save size={16} />
                    {saving ? "सेव हो रहा है..." : "सूचना सेटिंग्स सेव करें"}
                  </button>
                </div>
              </div>
            )}

            {activeTab === "preferences" && (
              <div className="fw-form-grid">
                <div className="fw-card-header">
                  <div>
                    <h2 className="fw-card-title">भाषा और इकाई</h2>
                    <p className="fw-card-subtitle">पूरे ऐप में क्षेत्रफल और तारीख का प्रदर्शन</p>
                  </div>
                </div>

                <div className="fw-form-row">
                  <div className="fw-field">
                    <label htmlFor="pref-lang">भाषा</label>
                    <select
                      id="pref-lang"
                      className="fw-select"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      <option value="hindi">हिंदी</option>
                      <option value="english">English</option>
                    </select>
                  </div>

                  <div className="fw-field">
                    <label htmlFor="pref-unit">क्षेत्रफल की इकाई</label>
                    <select
                      id="pref-unit"
                      className="fw-select"
                      value={preferences.areaUnit}
                      onChange={(e) => setPreferences((p) => ({ ...p, areaUnit: e.target.value }))}
                    >
                      <option value="acre">एकड़ (Acre)</option>
                      <option value="bigha">बीघा (Bigha)</option>
                      <option value="hectare">हेक्टेयर (Hectare)</option>
                    </select>
                  </div>
                </div>

                <div className="fw-form-row">
                  <div className="fw-field">
                    <label htmlFor="pref-date">तारीख प्रारूप</label>
                    <select
                      id="pref-date"
                      className="fw-select"
                      value={preferences.dateFormat}
                      onChange={(e) => setPreferences((p) => ({ ...p, dateFormat: e.target.value }))}
                    >
                      <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                      <option value="MM-DD-YYYY">MM-DD-YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>
                </div>

                <div>
                  <button type="button" className="fw-btn fw-btn-primary" onClick={handleSavePreferencesAndLanguage} disabled={saving}>
                    <Save size={16} />
                    {saving ? "सेव हो रहा है..." : "वरीयताएँ सेव करें"}
                  </button>
                </div>
              </div>
            )}

            {activeTab === "account" && (
              <div className="fw-form-grid">
                <div className="fw-card-header">
                  <div>
                    <h2 className="fw-card-title">खाता और सुरक्षा</h2>
                    <p className="fw-card-subtitle">लॉगिन सत्र और डेटा गोपनीयता</p>
                  </div>
                </div>
                <p className="settings-muted">
                  आपकी खेती और प्रोफाइल जानकारी सुरक्षित रूप से MongoDB में संग्रहीत है और केवल आपको बेहतर सलाह देने के लिए उपयोग होती है।
                </p>
                <div>
                  <button type="button" className="fw-btn fw-btn-danger" onClick={handleLogout}>
                    <LogOut size={16} />
                    लॉगआउट करें
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <FormModal
        open={fieldModalOpen}
        title={editingFieldId ? "खेत संपादित करें" : "नया खेत जोड़ें"}
        onClose={() => setFieldModalOpen(false)}
        onSubmit={handleSaveField}
        submitLabel={editingFieldId ? "अपडेट करें" : "जोड़ें"}
        saving={fieldSaving}
        error={fieldModalError}
      >
        <div className="fw-field">
          <label htmlFor="sf-name">खेत का नाम</label>
          <input
            id="sf-name"
            className="fw-input"
            value={fieldForm.name}
            onChange={(e) => setFieldForm((p) => ({ ...p, name: e.target.value }))}
          />
        </div>
        <div className="fw-form-row">
          <div className="fw-field">
            <label htmlFor="sf-area">क्षेत्रफल ({getAreaUnitLabel(areaUnit)})</label>
            <div className="fw-input-addon">
              <input
                id="sf-area"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                value={fieldForm.area}
                onChange={(e) => setFieldForm((p) => ({ ...p, area: e.target.value }))}
              />
              <span>{getAreaUnitLabel(areaUnit)}</span>
            </div>
          </div>
          <div className="fw-field">
            <label htmlFor="sf-loc">स्थान</label>
            <input
              id="sf-loc"
              className="fw-input"
              value={fieldForm.location}
              onChange={(e) => setFieldForm((p) => ({ ...p, location: e.target.value }))}
            />
          </div>
        </div>
        <div className="fw-form-row">
          <div className="fw-field">
            <label htmlFor="sf-soil">मिट्टी</label>
            <input
              id="sf-soil"
              className="fw-input"
              value={fieldForm.soilType}
              onChange={(e) => setFieldForm((p) => ({ ...p, soilType: e.target.value }))}
            />
          </div>
          <div className="fw-field">
            <label htmlFor="sf-irr">सिंचाई</label>
            <input
              id="sf-irr"
              className="fw-input"
              value={fieldForm.irrigationSource}
              onChange={(e) => setFieldForm((p) => ({ ...p, irrigationSource: e.target.value }))}
            />
          </div>
        </div>
      </FormModal>

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="खेत हटाएँ?"
        message={deleteTarget ? `क्या आप "${deleteTarget.name}" खेत हटाना चाहते हैं?` : ""}
        confirmLabel="हाँ, हटाएँ"
        loading={deleting}
        onConfirm={handleConfirmDeleteField}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default Settings;
