import { useEffect, useRef, useState } from "react";
import {
  Stethoscope,
  Camera,
  Upload,
  Sprout,
  MapPin,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  History,
  Loader2,
  Trash2,
  Volume2,
  Square,
  Sparkles,
  Leaf,
  Bug,
  Droplets,
  SunMedium,
} from "lucide-react";
import {
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  analyzeCropDoctor,
  getCropDoctorHistory,
} from "../services/api";
import { getAllCropConfigs } from "../services/cropConfigService";
import { prepareCropDoctorImage } from "../utils/imageUpload";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/speech";
import AiProviderSelector from "../components/AiProviderSelector";
import {
  formatAiProviderLabel,
  getSavedAiProvider,
  saveAiProvider,
} from "../utils/aiProvider";
import "./CropDoctor.css";

const CATEGORY_META = {
  disease: { label: "रोग / संक्रमण", icon: Leaf, tone: "danger" },
  pest: { label: "कीट क्षति", icon: Bug, tone: "warn" },
  nutrient_deficiency: { label: "पोषक तत्व की कमी", icon: Droplets, tone: "info" },
  abiotic_stress: { label: "मौसम / पानी तनाव", icon: SunMedium, tone: "warn" },
  healthy_or_unclear: { label: "स्वस्थ या अतिरिक्त जानकारी आवश्यक", icon: HelpCircle, tone: "neutral" },
};

const SEVERITY_LABELS = {
  low: { text: "कम गंभीरता", tone: "low" },
  moderate: { text: "मध्यम गंभीरता", tone: "moderate" },
  high: { text: "उच्च गंभीरता", tone: "high" },
  unknown: { text: "अस्पष्ट (अतिरिक्त जांच आवश्यक)", tone: "unknown" },
};

const CONFIDENCE_LABELS = {
  low: "कम विश्वास",
  moderate: "मध्यम विश्वास",
  high: "अच्छा प्रारंभिक संकेत",
};

const formatHistoryDate = (iso) => {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("hi-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
};

export default function CropDoctor() {
  const [farmerCrops, setFarmerCrops] = useState([]);
  const [fields, setFields] = useState([]);
  const [cropOptions, setCropOptions] = useState([]);

  const [selectedCropKey, setSelectedCropKey] = useState("");
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const [symptomsNote, setSymptomsNote] = useState("");

  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState("");
  const [imageError, setImageError] = useState("");

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [aiProvider, setAiProvider] = useState(() => getSavedAiProvider());
  const [submitError, setSubmitError] = useState("");
  const [activeDiagnosis, setActiveDiagnosis] = useState(null);

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const galleryInputRef = useRef(null);
  const mobileCameraInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const ttsSupported = isTtsSupported();

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const farmerId = getCurrentFarmerId();
        const [cropsRes, fieldsRes, configsMap, historyRes] = await Promise.all([
          farmerId ? getCropsByFarmerId(farmerId).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
          farmerId ? getFieldsByFarmerId(farmerId).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
          getAllCropConfigs().catch(() => ({})),
          getCropDoctorHistory({ limit: 20 }).catch(() => ({ data: [] })),
        ]);

        if (!active) return;

        const loadedCrops = Array.isArray(cropsRes?.data) ? cropsRes.data : [];
        const loadedFields = Array.isArray(fieldsRes?.data) ? fieldsRes.data : [];
        const masterNames = Object.keys(configsMap || {});
        const farmerCropNames = loadedCrops.map((c) => c.crop).filter(Boolean);
        const uniqueCropNames = Array.from(new Set([...farmerCropNames, ...masterNames]));

        setFarmerCrops(loadedCrops);
        setFields(loadedFields);
        setCropOptions(uniqueCropNames);

        const activeCrop = loadedCrops.find((c) => c.status === "active") || loadedCrops[0];
        if (activeCrop) {
          setSelectedCropKey(`farmer:${activeCrop._id}`);
          const linkedFieldId = activeCrop.fieldId?._id || activeCrop.fieldId || "";
          if (linkedFieldId) setSelectedFieldId(String(linkedFieldId));
        } else if (uniqueCropNames.length > 0) {
          setSelectedCropKey(`name:${uniqueCropNames[0]}`);
        }

        const loadedHistory = Array.isArray(historyRes?.data) ? historyRes.data : [];
        setHistory(loadedHistory);
        if (loadedHistory.length > 0) {
          setActiveDiagnosis(loadedHistory[0]);
        }
      } finally {
        if (active) setHistoryLoading(false);
      }
    };

    loadInitial();

    return () => {
      active = false;
      stopLiveCamera();
      stopSpeaking();
    };
  }, []);

  const handleCropChange = (val) => {
    setSelectedCropKey(val);
    if (val.startsWith("farmer:")) {
      const id = val.slice("farmer:".length);
      const matched = farmerCrops.find((c) => String(c._id) === id);
      const linkedFieldId = matched?.fieldId?._id || matched?.fieldId || "";
      if (linkedFieldId) {
        setSelectedFieldId(String(linkedFieldId));
      }
    }
  };

  const resolveSelectedCropPayload = () => {
    if (selectedCropKey.startsWith("farmer:")) {
      const id = selectedCropKey.slice("farmer:".length);
      const matched = farmerCrops.find((c) => String(c._id) === id);
      if (matched) {
        return { cropId: matched._id, cropName: matched.crop };
      }
    }
    if (selectedCropKey.startsWith("name:")) {
      return { cropId: "", cropName: selectedCropKey.slice("name:".length) };
    }
    return { cropId: "", cropName: selectedCropKey };
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setImageError("");
    setSubmitError("");
    try {
      const { imageDataUrl, thumbnailDataUrl: thumb } = await prepareCropDoctorImage(file);
      setPreviewDataUrl(imageDataUrl);
      setThumbnailDataUrl(thumb);
    } catch (err) {
      setImageError(err?.message || "तस्वीर लोड नहीं हो सकी।");
    }
  };

  const handleOpenCamera = async () => {
    setCameraError("");
    setImageError("");

    // Use native camera capture directly on coarse-pointer / touch mobile devices
    const isTouchDevice = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)")?.matches;
    if (isTouchDevice || !navigator.mediaDevices?.getUserMedia) {
      mobileCameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError("कैमरा एक्सेस नहीं मिला। कृपया मोबाइल कैमरा या गैलरी से फोटो चुनें।");
      mobileCameraInputRef.current?.click();
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const fullDataUrl = canvas.toDataURL("image/jpeg", 0.85);

    const thumbScale = Math.min(1, 280 / Math.max(video.videoWidth, video.videoHeight));
    const thumbCanvas = document.createElement("canvas");
    thumbCanvas.width = Math.round(video.videoWidth * thumbScale);
    thumbCanvas.height = Math.round(video.videoHeight * thumbScale);
    thumbCanvas.getContext("2d").drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumbDataUrl = thumbCanvas.toDataURL("image/jpeg", 0.72);

    setPreviewDataUrl(fullDataUrl);
    setThumbnailDataUrl(thumbDataUrl);
    stopLiveCamera();
  };

  const handleAnalyzeSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");
    stopSpeaking();
    setSpeaking(false);

    const { cropId, cropName } = resolveSelectedCropPayload();
    if (!cropName) {
      setSubmitError("कृपया जांच के लिए फसल चुनें।");
      return;
    }
    if (!previewDataUrl) {
      setSubmitError("कृपया पहले फसल या प्रभावित पत्ती की फोटो लें या अपलोड करें।");
      return;
    }

    setAnalyzing(true);
    try {
      const res = await analyzeCropDoctor({
        cropName,
        cropId,
        fieldId: selectedFieldId,
        imageDataUrl: previewDataUrl,
        thumbnailDataUrl,
        symptomsNote,
        provider: aiProvider,
      });

      const savedRecord = res?.data;
      if (savedRecord) {
        setActiveDiagnosis(savedRecord);
        setHistory((prev) => [savedRecord, ...prev.filter((item) => item._id !== savedRecord._id)].slice(0, 20));
      }
    } catch (err) {
      setSubmitError(err?.message || "फसल जांच के दौरान त्रुटि आई। कृपया पुनः प्रयास करें।");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReadDiagnosis = () => {
    const a = activeDiagnosis?.analysis;
    if (!a || !ttsSupported) return;

    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }

    const parts = [
      `फसल ${a.selectedCrop} की प्रारंभिक जांच।`,
      `संदिग्ध समस्या: ${a.suspectedProblem}।`,
      a.visibleSymptoms?.length ? `मुख्य लक्षण: ${a.visibleSymptoms.slice(0, 3).join(', ')}।` : "",
      a.recommendedActions?.length ? `सुझाए गए कदम: ${a.recommendedActions.slice(0, 3).join(', ')}।` : "",
      a.whenToConsultExpert || "",
    ].filter(Boolean);

    speakText(parts.join(" "), {
      lang: "hi-IN",
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const analysis = activeDiagnosis?.analysis || null;
  const catMeta = analysis ? (CATEGORY_META[analysis.problemCategory] || CATEGORY_META.healthy_or_unclear) : null;
  const sevMeta = analysis ? (SEVERITY_LABELS[analysis.severity] || SEVERITY_LABELS.unknown) : null;
  const CategoryIcon = catMeta?.icon || HelpCircle;

  return (
    <div className="cd-page">
      <header className="cd-header">
        <div>
          <div className="cd-badge">
            <Stethoscope size={15} /> AI Crop Doctor
          </div>
          <h1>AI फसल डॉक्टर (रोग, कीट व पोषक जांच)</h1>
          <p>
            प्रभावित पत्ती, तने या फसल की साफ तस्वीर अपलोड करें और सुरक्षित प्रारंभिक जांच व अगले कदम प्राप्त करें।
          </p>
        </div>
      </header>

      <div className="cd-grid">
        {/* Left column: Upload & Selection Form */}
        <section className="cd-card cd-upload-card">
          <h2>1. तस्वीर चुनें और फसल विवरण दें</h2>

          <form onSubmit={handleAnalyzeSubmit} className="cd-form">
            <div className="cd-capture-actions">
              <button type="button" className="cd-action-btn" onClick={handleOpenCamera}>
                <Camera size={18} /> कैमरा से फोटो लें
              </button>
              <button
                type="button"
                className="cd-action-btn cd-action-secondary"
                onClick={() => galleryInputRef.current?.click()}
              >
                <Upload size={18} /> गैलरी से चुनें
              </button>

              <input
                ref={mobileCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />
            </div>

            {cameraError && <div className="cd-inline-warn">{cameraError}</div>}
            {imageError && <div className="cd-inline-error">{imageError}</div>}

            {cameraOpen && (
              <div className="cd-live-camera">
                <video ref={videoRef} autoPlay playsInline muted />
                <div className="cd-live-camera-controls">
                  <button type="button" className="cd-primary-btn" onClick={handleCaptureFrame}>
                    फोटो कैप्चर करें
                  </button>
                  <button type="button" className="cd-secondary-btn" onClick={stopLiveCamera}>
                    रद्द करें
                  </button>
                </div>
              </div>
            )}

            {previewDataUrl ? (
              <div className="cd-preview-box">
                <img src={previewDataUrl} alt="फसल की चुनी गई तस्वीर" />
                <button
                  type="button"
                  className="cd-remove-img-btn"
                  onClick={() => {
                    setPreviewDataUrl("");
                    setThumbnailDataUrl("");
                  }}
                  aria-label="तस्वीर हटाएं"
                >
                  <Trash2 size={15} /> बदलें
                </button>
              </div>
            ) : (
              !cameraOpen && (
                <div
                  className="cd-dropzone"
                  onClick={() => galleryInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") galleryInputRef.current?.click();
                  }}
                >
                  <Camera size={32} />
                  <strong>प्रभावित पत्ती या पौधे की साफ तस्वीर अपलोड करें</strong>
                  <span>बेहतर जांच के लिए दिन के उजाले में पास से फोटो लें (JPG/PNG/WEBP)</span>
                </div>
              )
            )}

            <div className="cd-field-group">
              <label htmlFor="cd-crop-select">
                <Sprout size={15} /> फसल चुनें <span className="cd-req">*</span>
              </label>
              <select
                id="cd-crop-select"
                value={selectedCropKey}
                onChange={(e) => handleCropChange(e.target.value)}
                required
              >
                <option value="">-- फसल चुनें --</option>
                {farmerCrops.length > 0 && (
                  <optgroup label="आपकी दर्ज फसलें">
                    {farmerCrops.map((c) => (
                      <option key={c._id} value={`farmer:${c._id}`}>
                        {c.crop} {c.fieldId?.name ? `(${c.fieldId.name})` : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
                {cropOptions.length > 0 && (
                  <optgroup label="अन्य फसलें">
                    {cropOptions.map((name) => (
                      <option key={name} value={`name:${name}`}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="cd-field-group">
              <label htmlFor="cd-field-select">
                <MapPin size={15} /> खेत चुनें (वैकल्पिक)
              </label>
              <select
                id="cd-field-select"
                value={selectedFieldId}
                onChange={(e) => setSelectedFieldId(e.target.value)}
              >
                <option value="">-- खेत वैकल्पिक है --</option>
                {fields.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name} ({f.area} इकाई{f.soilType ? `, ${f.soilType}` : ""})
                  </option>
                ))}
              </select>
            </div>

            <div className="cd-field-group">
              <label htmlFor="cd-symptoms-note">दिखने वाले लक्षण या अतिरिक्त जानकारी (वैकल्पिक)</label>
              <textarea
                id="cd-symptoms-note"
                rows={3}
                value={symptomsNote}
                onChange={(e) => setSymptomsNote(e.target.value)}
                placeholder="जैसे: पत्तियों पर पीले/भूरे धब्बे, कीड़ा दिखना, सिंचाई के बाद मुरझाना..."
                maxLength={1000}
              />
            </div>

            <div className="cd-field-group">
              <AiProviderSelector value={aiProvider} onChange={setAiProvider} />
            </div>

            {submitError && (
              <div className="cd-inline-error" role="alert" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <span>{submitError}</span>
                <button
                  type="button"
                  className="cd-secondary-btn"
                  style={{ alignSelf: "flex-start", fontSize: "12.5px", padding: "6px 10px" }}
                  onClick={() => {
                    const next = aiProvider === "nvidia" ? "gemini" : "nvidia";
                    saveAiProvider(next);
                    setAiProvider(next);
                    setSubmitError("");
                  }}
                >
                  {aiProvider === "nvidia" ? "Krishi Pro पर बदलें" : "Krishi Smart पर बदलें"}
                </button>
              </div>
            )}

            <button
              type="submit"
              className="cd-submit-btn"
              disabled={analyzing || !previewDataUrl}
            >
              {analyzing ? (
                <>
                  <Loader2 size={18} className="fw-spin" /> तस्वीर की जांच हो रही है...
                </>
              ) : (
                <>
                  <Sparkles size={18} /> AI फसल जांच शुरू करें
                </>
              )}
            </button>
          </form>
        </section>

        {/* Right column: Diagnosis Report */}
        <section className="cd-card cd-result-card">
          <div className="cd-result-header">
            <h2>2. AI जांच रिपोर्ट</h2>
            {analysis && ttsSupported && (
              <button
                type="button"
                className={`cd-speak-btn ${speaking ? "is-stop" : ""}`}
                onClick={handleReadDiagnosis}
              >
                {speaking ? (
                  <>
                    <Square size={14} /> रोकें
                  </>
                ) : (
                  <>
                    <Volume2 size={15} /> रिपोर्ट सुनें
                  </>
                )}
              </button>
            )}
          </div>

          {analyzing && (
            <div className="cd-empty-state">
              <Loader2 size={32} className="fw-spin cd-empty-icon" />
              <h3>तस्वीर व फसल संदर्भ का विश्लेषण हो रहा है...</h3>
              <p>कृपया कुछ सेकंड प्रतीक्षा करें।</p>
            </div>
          )}

          {!analyzing && !analysis && (
            <div className="cd-empty-state">
              <Stethoscope size={36} className="cd-empty-icon" />
              <h3>अभी कोई जांच रिपोर्ट खुली नहीं है</h3>
              <p>बाईं ओर फसल की फोटो चुनें और “AI फसल जांच शुरू करें” दबाएं, या नीचे इतिहास से रिपोर्ट देखें।</p>
            </div>
          )}

          {!analyzing && analysis && (
            <div className="cd-report">
              <div className="cd-report-top">
                <div className="cd-report-badges">
                  <span className="cd-pill cd-pill-crop">
                    <Sprout size={14} /> {analysis.selectedCrop}
                  </span>
                  <span className={`cd-pill cd-pill-${catMeta.tone}`}>
                    <CategoryIcon size={14} /> {catMeta.label}
                  </span>
                  <span className={`cd-pill cd-sev-${sevMeta.tone}`}>
                    {sevMeta.text}
                  </span>
                  {activeDiagnosis?.providerUsed && (
                    <span className="cd-pill cd-pill-neutral">
                      {formatAiProviderLabel(activeDiagnosis.providerUsed, activeDiagnosis.fallbackUsed)}
                    </span>
                  )}
                </div>

                <h3>{analysis.suspectedProblem}</h3>

                <div className="cd-confidence-row">
                  <span>
                    अनुमानित संकेत: <strong>{analysis.confidenceScore}%</strong> ({CONFIDENCE_LABELS[analysis.confidenceLevel] || "प्रारंभिक"})
                  </span>
                  <div className="cd-confidence-track">
                    <div
                      className="cd-confidence-fill"
                      style={{ width: `${analysis.confidenceScore}%` }}
                    />
                  </div>
                </div>
              </div>

              {analysis.needsMoreInfo && (
                <div className="cd-followup-box">
                  <div className="cd-section-title">
                    <HelpCircle size={16} /> पक्की पहचान के लिए अतिरिक्त जानकारी / साफ फोटो चाहिए
                  </div>
                  {analysis.followUpQuestions?.length > 0 ? (
                    <ul>
                      {analysis.followUpQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>कृपया प्रभावित पत्ती के निचले हिस्से और पूरे पौधे की एक और साफ फोटो लेकर पुनः जांच करें।</p>
                  )}
                </div>
              )}

              <div className="cd-report-sections">
                <div className="cd-report-section">
                  <h4>दिखने वाले प्रमुख लक्षण</h4>
                  <ul>
                    {analysis.visibleSymptoms.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="cd-report-section">
                  <h4>संभावित कारण</h4>
                  <ul>
                    {analysis.possibleCauses.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="cd-report-section cd-section-action">
                  <h4><CheckCircle2 size={16} /> सुझाए गए सुरक्षित अगले कदम</h4>
                  <ul>
                    {analysis.recommendedActions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="cd-report-section">
                  <h4>रोकथाम व भविष्य की सावधानियां</h4>
                  <ul>
                    {analysis.preventionAdvice.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="cd-expert-box">
                <AlertTriangle size={18} />
                <div>
                  <strong>कृषि विशेषज्ञ से कब संपर्क करें:</strong>
                  <p>{analysis.whenToConsultExpert}</p>
                </div>
              </div>

              <div className="cd-safety-box">
                <ShieldAlert size={18} />
                <div>
                  <strong>महत्वपूर्ण सुरक्षा सूचना:</strong>
                  <p>{analysis.safetyNotice}</p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom History Section */}
      <section className="cd-card cd-history-card">
        <div className="cd-history-head">
          <h2><History size={18} /> पिछली फसल जांच का इतिहास</h2>
          <span>{history.length} रिकॉर्ड</span>
        </div>

        {historyLoading ? (
          <p className="cd-muted">जांच इतिहास लोड हो रहा है...</p>
        ) : history.length === 0 ? (
          <p className="cd-muted">अभी तक कोई फसल जांच सहेजी नहीं गई है।</p>
        ) : (
          <div className="cd-history-grid">
            {history.map((item) => {
              const isSelected = activeDiagnosis?._id === item._id;
              return (
                <button
                  key={item._id}
                  type="button"
                  className={`cd-history-item ${isSelected ? "active" : ""}`}
                  onClick={() => setActiveDiagnosis(item)}
                >
                  {item.imageThumbnail ? (
                    <img src={item.imageThumbnail} alt={item.cropName} className="cd-history-thumb" />
                  ) : (
                    <div className="cd-history-thumb cd-history-placeholder">
                      <Sprout size={20} />
                    </div>
                  )}
                  <div className="cd-history-meta">
                    <div className="cd-history-title-row">
                      <strong>{item.cropName}</strong>
                      <span>{item.analysis?.confidenceScore ?? 0}%</span>
                    </div>
                    <p>{item.analysis?.suspectedProblem || "जांच रिपोर्ट"}</p>
                    <small>
                      {item.fieldName ? `${item.fieldName} • ` : ""}
                      {formatHistoryDate(item.createdAt)}
                    </small>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
