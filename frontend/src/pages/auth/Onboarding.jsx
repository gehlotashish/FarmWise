import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  LandPlot,
  Layers,
  MapPin,
  Phone,
  Plus,
  Sprout,
  Trash2,
  User,
  CalendarDays,
  Loader2,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import farmwiseLogo from "../../assets/farmwise-logo.svg";
import {
  createCrop,
  createField,
  deleteField,
  getCropsByFarmerId,
  getCurrentFarmerId,
  getFarmerById,
  getFieldsByFarmerId,
  updateCrop,
  updateFarmer,
  updateField,
} from "../../services/api";
import { getCropsMaster, getDistricts, getStates } from "../../services/masterDataService";
import { getUserData, saveFields, saveCrops, updateUserData } from "../../utils/userData";
import {
  convertAreaFromAcres,
  convertAreaToAcres,
  formatArea,
  getAreaUnitLabel,
  normalizeAreaUnit,
} from "../../utils/areaUnits";
import {
  CROP_VARIETY_SUGGESTIONS,
  ONBOARDING_STEPS,
  computeMaxAllowedStep,
  resolveResumeStep,
} from "../../utils/onboardingState";
import "./Onboarding.css";

const makeEmptyField = (defaultLocation = "") => ({
  localKey: `field-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  _id: null,
  name: "",
  area: "",
  location: defaultLocation,
  soilType: "",
  irrigationSource: "",
});

function Onboarding() {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);
  const hydratingRef = useRef(false);
  const location = useLocation();
  const farmerId = getCurrentFarmerId();

  const [hydrating, setHydrating] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState("");
  const [currentStep, setCurrentStep] = useState(2);

  // Master data
  const [states, setStates] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [districtsLoading, setDistrictsLoading] = useState(false);
  const [masterCrops, setMasterCrops] = useState([]);

  // Step 2: Personal
  const [email, setEmail] = useState(() => location.state?.email || getUserData()?.email || "");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");

  // Step 3: Location
  const [stateName, setStateName] = useState("");
  const [districtSelect, setDistrictSelect] = useState("");
  const [customDistrict, setCustomDistrict] = useState("");
  const [village, setVillage] = useState("");
  const [locationText, setLocationText] = useState("");

  // Step 4: Farm Details & Fields
  const [landArea, setLandArea] = useState("");
  const [landUnit, setLandUnit] = useState("acre");
  const [numberOfFields, setNumberOfFields] = useState("1");
  const [fields, setFields] = useState([makeEmptyField()]);
  const [removedFieldIds, setRemovedFieldIds] = useState([]);

  // Step 5–7: Crop Status, Selection, Sowing
  const [hasCurrentCrop, setHasCurrentCrop] = useState(null);
  const [selectedCrop, setSelectedCrop] = useState("");
  const [cropVariety, setCropVariety] = useState("");
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const [cropArea, setCropArea] = useState("");
  const [sowingDate, setSowingDate] = useState("");
  const [savedCropId, setSavedCropId] = useState(null);
  const [existingServerCrops, setExistingServerCrops] = useState([]);

  // Server snapshot for step gating & completion check
  const [farmerSnapshot, setFarmerSnapshot] = useState(null);

  const resolvedDistrict = districtSelect === "__other__" ? customDistrict.trim() : districtSelect;

  const hydrateOnboarding = useCallback(async () => {
    if (!farmerId) {
      navigateRef.current("/login", { replace: true });
      return;
    }
    if (hydratingRef.current) return;
    hydratingRef.current = true;

    setHydrating(true);
    setLoadError("");
    try {
      const [farmerRes, fieldsRes, cropsRes, statesData, cropsMasterData] = await Promise.all([
        getFarmerById(farmerId),
        getFieldsByFarmerId(farmerId),
        getCropsByFarmerId(farmerId),
        getStates().catch(() => []),
        getCropsMaster().catch(() => []),
      ]);

      const farmer = farmerRes?.data;
      if (!farmer) {
        throw new Error("किसान खाता नहीं मिला।");
      }

      if (farmer.profileCompleted) {
        updateUserData({
          farmerId,
          email: farmer.email,
          profile: farmer,
          hasExistingData: true,
        });
        navigateRef.current("/", { replace: true });
        return;
      }

      const serverFields = fieldsRes?.data || [];
      const serverCrops = cropsRes?.data || [];
      const unit = normalizeAreaUnit(farmer.landUnit || "acre");

      setFarmerSnapshot(farmer);
      setStates(statesData || []);
      setMasterCrops(cropsMasterData || []);
      setExistingServerCrops(serverCrops);

      setEmail(farmer.email || "");
      setName(farmer.name || "");
      setMobile(farmer.mobile || "");

      const initState = farmer.state || "";
      const initDistrict = farmer.district || "";
      setStateName(initState);
      setVillage(farmer.village || "");
      setLocationText(
        farmer.location ||
          [farmer.village, initDistrict, initState].filter(Boolean).join(", ")
      );

      if (initState) {
        try {
          const distList = await getDistricts(initState);
          setDistricts(distList || []);
          if (initDistrict && (distList || []).includes(initDistrict)) {
            setDistrictSelect(initDistrict);
          } else if (initDistrict) {
            setDistrictSelect("__other__");
            setCustomDistrict(initDistrict);
          }
        } catch {
          setDistricts([]);
          if (initDistrict) {
            setDistrictSelect("__other__");
            setCustomDistrict(initDistrict);
          }
        }
      }

      setLandUnit(unit);
      if (farmer.landArea !== undefined && farmer.landArea !== null && Number(farmer.landArea) > 0) {
        const displayLand = convertAreaFromAcres(farmer.landArea, unit);
        setLandArea(String(Number(displayLand.toFixed(2))));
      }
      setNumberOfFields(String(Math.max(1, Number(farmer.numberOfFields || serverFields.length || 1))));

      if (serverFields.length > 0) {
        setFields(
          serverFields.map((f) => ({
            localKey: f._id,
            _id: f._id,
            name: f.name || "",
            area: String(Number(convertAreaFromAcres(f.area, unit).toFixed(2))),
            location: f.location || "",
            soilType: f.soilType || "",
            irrigationSource: f.irrigationSource || "",
          }))
        );
      } else {
        setFields([makeEmptyField([farmer.village, initDistrict, initState].filter(Boolean).join(", "))]);
      }

      setHasCurrentCrop(farmer.hasCurrentCrop ?? null);
      const activeCrop = serverCrops.find((c) => c.status === "active") || serverCrops[0] || null;
      if (activeCrop) {
        setSavedCropId(activeCrop._id);
        setSelectedCrop(activeCrop.crop || farmer.currentCrop || "");
        setCropVariety(farmer.currentCropVariety || "");
        setSelectedFieldId(String(activeCrop.fieldId || serverFields[0]?._id || ""));
        setCropArea(String(Number(convertAreaFromAcres(activeCrop.area, unit).toFixed(2))));
        setSowingDate(activeCrop.sowingDate ? String(activeCrop.sowingDate).slice(0, 10) : "");
      } else {
        setSelectedCrop(farmer.currentCrop || "");
        setCropVariety(farmer.currentCropVariety || "");
        if (serverFields[0]?._id) setSelectedFieldId(String(serverFields[0]._id));
      }

      const resumed = resolveResumeStep(farmer, serverFields, serverCrops);
      setCurrentStep(resumed);
    } catch (err) {
      setLoadError(err.message || "ऑनबोर्डिंग जानकारी लोड नहीं हो सकी।");
    } finally {
      hydratingRef.current = false;
      setHydrating(false);
    }
  }, [farmerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      hydrateOnboarding();
    }, 0);
    return () => clearTimeout(timer);
  }, [hydrateOnboarding]);

  // Dependent District dropdown loader
  const handleStateChange = async (newState) => {
    setStepError("");
    setStateName(newState);
    setDistrictSelect("");
    setCustomDistrict("");
    if (!newState) {
      setDistricts([]);
      return;
    }
    setDistrictsLoading(true);
    try {
      const list = await getDistricts(newState);
      setDistricts(Array.isArray(list) ? list : []);
    } catch {
      setDistricts([]);
    } finally {
      setDistrictsLoading(false);
    }
  };

  // Adjust field rows when numberOfFields changes cleanly without discarding saved _ids
  const handleNumberOfFieldsChange = (val) => {
    setStepError("");
    setNumberOfFields(val);
    const count = parseInt(val, 10);
    if (!Number.isFinite(count) || count < 1 || count > 20) return;
    setFields((prev) => {
      if (count === prev.length) return prev;
      if (count > prev.length) {
        const defaultLoc = locationText || [village, resolvedDistrict, stateName].filter(Boolean).join(", ");
        const extra = Array.from({ length: count - prev.length }, () => makeEmptyField(defaultLoc));
        return [...prev, ...extra];
      }
      const kept = prev.slice(0, count);
      const dropped = prev.slice(count).filter((f) => f._id).map((f) => f._id);
      if (dropped.length) setRemovedFieldIds((r) => [...new Set([...r, ...dropped])]);
      return kept;
    });
  };

  const handleLandUnitChange = (nextUnit) => {
    const validUnit = normalizeAreaUnit(nextUnit);
    if (validUnit === landUnit) return;
    if (landArea && Number(landArea) > 0) {
      const inAcres = convertAreaToAcres(Number(landArea), landUnit);
      setLandArea(String(Number(convertAreaFromAcres(inAcres, validUnit).toFixed(2))));
    }
    setFields((prev) =>
      prev.map((f) => {
        if (!f.area || Number(f.area) <= 0) return f;
        const inAcres = convertAreaToAcres(Number(f.area), landUnit);
        return { ...f, area: String(Number(convertAreaFromAcres(inAcres, validUnit).toFixed(2))) };
      })
    );
    if (cropArea && Number(cropArea) > 0) {
      const inAcres = convertAreaToAcres(Number(cropArea), landUnit);
      setCropArea(String(Number(convertAreaFromAcres(inAcres, validUnit).toFixed(2))));
    }
    setLandUnit(validUnit);
  };

  const updateFieldRow = (localKey, key, value) => {
    setStepError("");
    setFields((prev) => prev.map((f) => (f.localKey === localKey ? { ...f, [key]: value } : f)));
  };

  const addFieldRow = () => {
    const defaultLoc = locationText || [village, resolvedDistrict, stateName].filter(Boolean).join(", ");
    setFields((prev) => {
      const next = [...prev, makeEmptyField(defaultLoc)];
      setNumberOfFields(String(next.length));
      return next;
    });
  };

  const removeFieldRow = (localKey) => {
    setFields((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((f) => f.localKey === localKey);
      if (target?._id) {
        setRemovedFieldIds((r) => [...new Set([...r, target._id])]);
      }
      const next = prev.filter((f) => f.localKey !== localKey);
      setNumberOfFields(String(next.length));
      return next;
    });
  };

  const getFieldAvailableAcres = useCallback(
    (fieldId) => {
      const fieldObj = fields.find((f) => String(f._id) === String(fieldId));
      if (!fieldObj) return 0;
      const totalAcres = convertAreaToAcres(Number(fieldObj.area || 0), landUnit);
      const usedAcres = existingServerCrops
        .filter(
          (c) =>
            String(c.fieldId) === String(fieldId) &&
            c.status === "active" &&
            c._id !== savedCropId
        )
        .reduce((sum, c) => sum + Number(c.area || 0), 0);
      return Math.max(0, totalAcres - usedAcres);
    },
    [fields, landUnit, existingServerCrops, savedCropId]
  );

  // Step handlers with strict validation & DB persistence
  const submitStep2 = async () => {
    const trimmedName = name.trim();
    const trimmedMobile = mobile.trim();
    if (trimmedName.length < 2) {
      setStepError("कृपया कम से कम 2 अक्षरों का पूरा नाम दर्ज करें।");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(trimmedMobile)) {
      setStepError("कृपया 10 अंकों का वैध भारतीय मोबाइल नंबर दर्ज करें।");
      return;
    }

    setSaving(true);
    setStepError("");
    try {
      const res = await updateFarmer(farmerId, {
        name: trimmedName,
        mobile: trimmedMobile,
        onboardingStep: 3,
        profileCompleted: false,
      });
      setFarmerSnapshot(res.data);
      updateUserData({ profile: res.data });
      setCurrentStep(3);
    } catch (err) {
      setStepError(err.message || "व्यक्तिगत जानकारी सेव नहीं हो सकी।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep3 = async () => {
    if (!stateName) {
      setStepError("कृपया अपना राज्य चुनें।");
      return;
    }
    if (!resolvedDistrict) {
      setStepError("कृपया अपना जिला चुनें या दर्ज करें।");
      return;
    }
    if (village.trim().length < 2) {
      setStepError("कृपया अपने गाँव का नाम दर्ज करें।");
      return;
    }
    const finalLoc =
      locationText.trim() || `${village.trim()}, ${resolvedDistrict}, ${stateName}`;

    setSaving(true);
    setStepError("");
    try {
      const res = await updateFarmer(farmerId, {
        state: stateName,
        district: resolvedDistrict,
        village: village.trim(),
        location: finalLoc,
        onboardingStep: 4,
        profileCompleted: false,
      });
      setLocationText(finalLoc);
      setFarmerSnapshot(res.data);
      updateUserData({ profile: res.data });
      setFields((prev) =>
        prev.map((f) => (f.location?.trim() ? f : { ...f, location: finalLoc }))
      );
      setCurrentStep(4);
    } catch (err) {
      setStepError(err.message || "स्थान जानकारी सेव नहीं हो सकी।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep4 = async () => {
    const totalNum = Number(landArea);
    const numFields = parseInt(numberOfFields, 10);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setStepError("कृपया कुल भूमि का क्षेत्रफल 0 से अधिक दर्ज करें।");
      return;
    }
    if (!Number.isFinite(numFields) || numFields < 1 || fields.length < 1) {
      setStepError("कृपया कम से कम 1 खेत जोड़ें।");
      return;
    }

    let sumFieldInput = 0;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      const fArea = Number(f.area);
      if (!f.name.trim()) {
        setStepError(`कृपया खेत #${i + 1} का नाम दर्ज करें।`);
        return;
      }
      if (!Number.isFinite(fArea) || fArea <= 0) {
        setStepError(`कृपया खेत #${i + 1} का सही क्षेत्रफल (0 से अधिक) दर्ज करें।`);
        return;
      }
      if (!f.location.trim()) {
        setStepError(`कृपया खेत #${i + 1} का स्थान दर्ज करें।`);
        return;
      }
      sumFieldInput += fArea;
    }

    if (sumFieldInput > totalNum + 0.05) {
      setStepError(
        `सभी खेतों का कुल क्षेत्रफल (${sumFieldInput.toFixed(1)} ${getAreaUnitLabel(landUnit)}) आपकी कुल भूमि (${totalNum.toFixed(1)} ${getAreaUnitLabel(landUnit)}) से अधिक नहीं हो सकता।`
      );
      return;
    }

    setSaving(true);
    setStepError("");
    try {
      // Delete fields removed by user
      for (const delId of removedFieldIds) {
        try {
          await deleteField(delId);
        } catch {
          // ignore if field already deleted or has active crop check handled below
        }
      }
      setRemovedFieldIds([]);

      const persistedFields = [];
      for (const f of fields) {
        const payload = {
          name: f.name.trim(),
          area: Number(convertAreaToAcres(Number(f.area), landUnit).toFixed(4)),
          location: f.location.trim(),
          soilType: f.soilType.trim(),
          irrigationSource: f.irrigationSource.trim(),
        };
        const res = f._id ? await updateField(f._id, payload) : await createField(payload);
        persistedFields.push(res.data);
      }

      setFields(
        persistedFields.map((f) => ({
          localKey: f._id,
          _id: f._id,
          name: f.name || "",
          area: String(Number(convertAreaFromAcres(f.area, landUnit).toFixed(2))),
          location: f.location || "",
          soilType: f.soilType || "",
          irrigationSource: f.irrigationSource || "",
        }))
      );
      saveFields(persistedFields);

      if (!selectedFieldId || !persistedFields.some((f) => String(f._id) === String(selectedFieldId))) {
        setSelectedFieldId(String(persistedFields[0]._id));
      }

      const farmerRes = await updateFarmer(farmerId, {
        landArea: Number(convertAreaToAcres(totalNum, landUnit).toFixed(4)),
        landUnit,
        numberOfFields: persistedFields.length,
        onboardingStep: 5,
        profileCompleted: false,
      });
      setFarmerSnapshot(farmerRes.data);
      updateUserData({ profile: farmerRes.data });
      setCurrentStep(5);
    } catch (err) {
      setStepError(err.message || "खेत और भूमि विवरण सेव नहीं हो सके।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep5 = async (choice) => {
    const planted = choice ?? hasCurrentCrop;
    if (planted !== true && planted !== false) {
      setStepError("कृपया एक विकल्प चुनें।");
      return;
    }

    setHasCurrentCrop(planted);
    setSaving(true);
    setStepError("");
    try {
      const nextStep = planted ? 6 : 8;
      const payload = planted
        ? { hasCurrentCrop: true, onboardingStep: 6, profileCompleted: false }
        : {
            hasCurrentCrop: false,
            currentCrop: "",
            currentCropVariety: "",
            onboardingStep: 8,
            profileCompleted: false,
          };
      const res = await updateFarmer(farmerId, payload);
      setFarmerSnapshot(res.data);
      updateUserData({ profile: res.data });
      setCurrentStep(nextStep);
    } catch (err) {
      setStepError(err.message || "फसल स्थिति सेव नहीं हो सकी।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep6 = async () => {
    if (!selectedCrop) {
      setStepError("कृपया फसल चुनें।");
      return;
    }
    if (!selectedFieldId) {
      setStepError("कृपया खेत चुनें।");
      return;
    }
    const cAreaNum = Number(cropArea);
    if (!Number.isFinite(cAreaNum) || cAreaNum <= 0) {
      setStepError("कृपया फसल का क्षेत्रफल 0 से अधिक दर्ज करें।");
      return;
    }

    const cropAcres = convertAreaToAcres(cAreaNum, landUnit);
    const availableAcres = getFieldAvailableAcres(selectedFieldId);
    if (cropAcres > availableAcres + 1e-4) {
      setStepError(
        `चयनित खेत में केवल ${formatArea(availableAcres, landUnit)} उपलब्ध है। कृपया इससे कम क्षेत्रफल दर्ज करें।`
      );
      return;
    }

    setSaving(true);
    setStepError("");
    try {
      const existingPrefs = Array.isArray(farmerSnapshot?.crops) ? farmerSnapshot.crops : [];
      const mergedPrefs = [...new Set([...existingPrefs, selectedCrop])];
      const res = await updateFarmer(farmerId, {
        hasCurrentCrop: true,
        currentCrop: selectedCrop,
        currentCropVariety: cropVariety.trim(),
        crops: mergedPrefs,
        onboardingStep: 7,
        profileCompleted: false,
      });
      setFarmerSnapshot(res.data);
      updateUserData({ profile: res.data, cropPreferences: mergedPrefs });
      setCurrentStep(7);
    } catch (err) {
      setStepError(err.message || "फसल चयन सेव नहीं हो सका।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep7 = async () => {
    if (!selectedFieldId) {
      setStepError("कृपया खेत चुनें।");
      return;
    }
    const cAreaNum = Number(cropArea);
    if (!Number.isFinite(cAreaNum) || cAreaNum <= 0) {
      setStepError("कृपया फसल का क्षेत्रफल 0 से अधिक दर्ज करें।");
      return;
    }
    if (!sowingDate) {
      setStepError("कृपया बुवाई की तारीख चुनें।");
      return;
    }

    const cropAcres = Number(convertAreaToAcres(cAreaNum, landUnit).toFixed(4));
    const availableAcres = getFieldAvailableAcres(selectedFieldId);
    if (cropAcres > availableAcres + 1e-4) {
      setStepError(
        `फसल का क्षेत्रफल चयनित खेत के उपलब्ध क्षेत्रफल (${formatArea(availableAcres, landUnit)}) से अधिक है।`
      );
      return;
    }

    setSaving(true);
    setStepError("");
    try {
      const cropPayload = {
        crop: selectedCrop,
        fieldId: selectedFieldId,
        area: cropAcres,
        sowingDate,
        status: "active",
      };
      const cropRes = savedCropId
        ? await updateCrop(savedCropId, cropPayload)
        : await createCrop(cropPayload);

      const savedCrop = cropRes.data;
      setSavedCropId(savedCrop._id);
      const updatedList = [
        ...existingServerCrops.filter((c) => c._id !== savedCrop._id),
        savedCrop,
      ];
      setExistingServerCrops(updatedList);
      saveCrops(updatedList);

      const farmerRes = await updateFarmer(farmerId, {
        currentCrop: selectedCrop,
        currentCropVariety: cropVariety.trim(),
        onboardingStep: 8,
        profileCompleted: false,
      });
      setFarmerSnapshot(farmerRes.data);
      updateUserData({ profile: farmerRes.data, currentCropId: savedCrop._id });
      setCurrentStep(8);
    } catch (err) {
      setStepError(err.message || "बुवाई विवरण सेव नहीं हो सका।");
    } finally {
      setSaving(false);
    }
  };

  const submitStep8Complete = async () => {
    setSaving(true);
    setStepError("");
    try {
      const res = await updateFarmer(farmerId, {
        onboardingStep: 9,
        profileCompleted: true,
      });
      setFarmerSnapshot(res.data);
      updateUserData({
        farmerId,
        email: res.data.email,
        profile: res.data,
        hasExistingData: true,
        onboardingCompleted: true,
      });
      setCurrentStep(9);
    } catch (err) {
      setStepError(err.message || "ऑनबोर्डिंग पूर्ण नहीं हो सकी। कृपया आवश्यक विवरण जाँचें।");
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => {
    setStepError("");
    if (currentStep === 8 && hasCurrentCrop === false) {
      setCurrentStep(5);
      return;
    }
    if (currentStep > 2) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const jumpToStep = (targetStep) => {
    setStepError("");
    const maxAllowed = computeMaxAllowedStep(farmerSnapshot, fields, existingServerCrops);
    if (targetStep >= 2 && targetStep <= maxAllowed) {
      setCurrentStep(targetStep);
    }
  };

  const progressPct = Math.round((currentStep / 9) * 100);
  const currentMeta = ONBOARDING_STEPS.find((s) => s.step === currentStep) || ONBOARDING_STEPS[1];
  const cropListOptions = useMemo(() => {
    const names = masterCrops.map((c) => c.nameHindi).filter(Boolean);
    if (selectedCrop && !names.includes(selectedCrop)) names.push(selectedCrop);
    return names;
  }, [masterCrops, selectedCrop]);

  const varietyOptions = CROP_VARIETY_SUGGESTIONS[selectedCrop] || [];

  if (hydrating) {
    return (
      <div className="ob-page">
        <div className="ob-shell">
          <div className="ob-loading-card">
            <Loader2 size={28} className="ob-spin" />
            <p>आपका ऑनबोर्डिंग डेटा लोड हो रहा है...</p>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="ob-page">
        <div className="ob-shell">
          <div className="ob-card">
            <h2>डेटा लोड करने में समस्या</h2>
            <p className="auth-error" role="alert">{loadError}</p>
            <button type="button" className="ob-btn ob-btn-primary" onClick={hydrateOnboarding}>
              पुनः प्रयास करें
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ob-page">
      <div className="ob-shell">
        {/* Brand */}
        <header className="ob-brand">
          <div className="ob-logo">
            <img src={farmwiseLogo} alt="FarmWise" className="ob-logo-img" />
          </div>
          <div>
            <h1>FarmWise</h1>
            <p>Smart Farming for Better Harvest</p>
          </div>
        </header>

        {/* Progress & Stepper */}
        <div className="ob-progress-card">
          <div className="ob-progress-top">
            <span>
              चरण {currentStep} / 9 • <strong>{currentMeta.title}</strong>
            </span>
            <b>{progressPct}% पूर्ण</b>
          </div>
          <div className="ob-progress-track">
            <div className="ob-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="ob-stepper" aria-label="ऑनबोर्डिंग चरण">
            {ONBOARDING_STEPS.map((item) => {
              const skipped = hasCurrentCrop === false && (item.step === 6 || item.step === 7);
              const done = item.step < currentStep && !skipped;
              const active = item.step === currentStep;
              return (
                <button
                  key={item.step}
                  type="button"
                  className={`ob-step-dot ${active ? "active" : ""} ${done ? "done" : ""} ${skipped ? "skipped" : ""}`}
                  onClick={() => item.step >= 2 && item.step < currentStep && !skipped && jumpToStep(item.step)}
                  disabled={item.step === 1 || item.step >= currentStep || skipped || currentStep === 9}
                  title={item.label}
                >
                  <span>{done ? <Check size={13} /> : item.step}</span>
                  <small>{item.label}</small>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Card */}
        <div className="ob-card">
          {stepError && (
            <p className="auth-error ob-step-alert" role="alert">
              {stepError}
            </p>
          )}

          {/* STEP 2: PERSONAL DETAILS */}
          {currentStep === 2 && (
            <form
              className="ob-step-body"
              onSubmit={(e) => {
                e.preventDefault();
                submitStep2();
              }}
              noValidate
            >
              <div className="ob-step-head">
                <div className="ob-step-icon"><User size={24} /></div>
                <div>
                  <h2>व्यक्तिगत जानकारी</h2>
                  <p>सत्यापित ईमेल: <strong>{email}</strong> (सत्यापित ✓)</p>
                </div>
              </div>

              <div className="ob-field">
                <label htmlFor="ob-name">पूरा नाम *</label>
                <input
                  id="ob-name"
                  className="ob-input"
                  placeholder="जैसे: अशिष शर्मा"
                  value={name}
                  onChange={(e) => { setName(e.target.value); setStepError(""); }}
                  disabled={saving}
                />
              </div>

              <div className="ob-field">
                <label htmlFor="ob-mobile">मोबाइल नंबर *</label>
                <div className="ob-input-icon">
                  <Phone size={17} />
                  <input
                    id="ob-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10 अंकों का मोबाइल नंबर"
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value.replace(/\D/g, ""));
                      setStepError("");
                    }}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-actions end">
                <button type="submit" className="ob-btn ob-btn-primary" disabled={saving}>
                  {saving ? "सेव हो रहा है..." : "आगे बढ़ें"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: LOCATION DETAILS */}
          {currentStep === 3 && (
            <form
              className="ob-step-body"
              onSubmit={(e) => {
                e.preventDefault();
                submitStep3();
              }}
              noValidate
            >
              <div className="ob-step-head">
                <div className="ob-step-icon"><MapPin size={24} /></div>
                <div>
                  <h2>स्थान की जानकारी</h2>
                  <p>सही मौसम और नज़दीकी मंडी भाव पाने के लिए अपना स्थान चुनें।</p>
                </div>
              </div>

              <div className="ob-row-2">
                <div className="ob-field">
                  <label htmlFor="ob-state">राज्य *</label>
                  <select
                    id="ob-state"
                    className="ob-select"
                    value={stateName}
                    onChange={(e) => handleStateChange(e.target.value)}
                    disabled={saving}
                  >
                    <option value="">राज्य चुनें</option>
                    {states.map((s) => (
                      <option key={s.code || s.nameHindi} value={s.nameHindi}>
                        {s.nameHindi}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-district">जिला *</label>
                  <select
                    id="ob-district"
                    className="ob-select"
                    value={districtSelect}
                    onChange={(e) => { setDistrictSelect(e.target.value); setStepError(""); }}
                    disabled={saving || !stateName || districtsLoading}
                  >
                    <option value="">
                      {districtsLoading ? "जिले लोड हो रहे हैं..." : "जिला चुनें"}
                    </option>
                    {districts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                    <option value="__other__">अन्य जिला (मैनुअल लिखें)</option>
                  </select>
                </div>
              </div>

              {districtSelect === "__other__" && (
                <div className="ob-field">
                  <label htmlFor="ob-custom-district">जिले का नाम लिखें *</label>
                  <input
                    id="ob-custom-district"
                    className="ob-input"
                    placeholder="अपने जिले का नाम लिखें"
                    value={customDistrict}
                    onChange={(e) => { setCustomDistrict(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>
              )}

              <div className="ob-row-2">
                <div className="ob-field">
                  <label htmlFor="ob-village">गाँव / कस्बा *</label>
                  <input
                    id="ob-village"
                    className="ob-input"
                    placeholder="अपने गाँव का नाम लिखें"
                    value={village}
                    onChange={(e) => { setVillage(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-location">पूरा स्थान (मौसम के लिए)</label>
                  <input
                    id="ob-location"
                    className="ob-input"
                    placeholder="जैसे: राऊ, इंदौर, मध्य प्रदेश"
                    value={locationText}
                    onChange={(e) => { setLocationText(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
                <button type="submit" className="ob-btn ob-btn-primary" disabled={saving}>
                  {saving ? "सेव हो रहा है..." : "आगे बढ़ें"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: FARM DETAILS */}
          {currentStep === 4 && (
            <form
              className="ob-step-body"
              onSubmit={(e) => {
                e.preventDefault();
                submitStep4();
              }}
              noValidate
            >
              <div className="ob-step-head">
                <div className="ob-step-icon"><LandPlot size={24} /></div>
                <div>
                  <h2>खेत और भूमि विवरण</h2>
                  <p>अपनी कुल कृषि भूमि, इकाई और खेतों की जानकारी दर्ज करें।</p>
                </div>
              </div>

              <div className="ob-row-3">
                <div className="ob-field">
                  <label htmlFor="ob-land-area">कुल भूमि क्षेत्रफल *</label>
                  <input
                    id="ob-land-area"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    className="ob-input"
                    placeholder="जैसे: 10"
                    value={landArea}
                    onChange={(e) => { setLandArea(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-land-unit">भूमि इकाई *</label>
                  <select
                    id="ob-land-unit"
                    className="ob-select"
                    value={landUnit}
                    onChange={(e) => handleLandUnitChange(e.target.value)}
                    disabled={saving}
                  >
                    <option value="bigha">बीघा (Bigha)</option>
                    <option value="acre">एकड़ (Acre)</option>
                    <option value="hectare">हेक्टेयर (Hectare)</option>
                  </select>
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-num-fields">खेतों की संख्या *</label>
                  <input
                    id="ob-num-fields"
                    type="number"
                    min="1"
                    max="20"
                    className="ob-input"
                    value={numberOfFields}
                    onChange={(e) => handleNumberOfFieldsChange(e.target.value)}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-fields-stack">
                {fields.map((f, idx) => (
                  <div key={f.localKey} className="ob-field-card">
                    <div className="ob-field-card-head">
                      <strong>खेत #{idx + 1}</strong>
                      {fields.length > 1 && (
                        <button
                          type="button"
                          className="ob-remove-btn"
                          onClick={() => removeFieldRow(f.localKey)}
                          aria-label="खेत हटाएँ"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>

                    <div className="ob-row-3">
                      <div className="ob-field">
                        <label htmlFor={`ob-fn-${f.localKey}`}>खेत का नाम *</label>
                        <input
                          id={`ob-fn-${f.localKey}`}
                          className="ob-input"
                          placeholder={`खेत ${idx + 1}`}
                          value={f.name}
                          onChange={(e) => updateFieldRow(f.localKey, "name", e.target.value)}
                        />
                      </div>

                      <div className="ob-field">
                        <label htmlFor={`ob-fa-${f.localKey}`}>
                          क्षेत्रफल ({getAreaUnitLabel(landUnit)}) *
                        </label>
                        <input
                          id={`ob-fa-${f.localKey}`}
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="any"
                          className="ob-input"
                          placeholder="जैसे: 4"
                          value={f.area}
                          onChange={(e) => updateFieldRow(f.localKey, "area", e.target.value)}
                        />
                      </div>

                      <div className="ob-field">
                        <label htmlFor={`ob-fl-${f.localKey}`}>स्थान *</label>
                        <input
                          id={`ob-fl-${f.localKey}`}
                          className="ob-input"
                          placeholder="गाँव / जिला"
                          value={f.location}
                          onChange={(e) => updateFieldRow(f.localKey, "location", e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="ob-row-2">
                      <div className="ob-field">
                        <label htmlFor={`ob-fs-${f.localKey}`}>मिट्टी का प्रकार</label>
                        <input
                          id={`ob-fs-${f.localKey}`}
                          className="ob-input"
                          placeholder="जैसे: काली / दोमट"
                          value={f.soilType}
                          onChange={(e) => updateFieldRow(f.localKey, "soilType", e.target.value)}
                        />
                      </div>

                      <div className="ob-field">
                        <label htmlFor={`ob-fi-${f.localKey}`}>सिंचाई स्रोत</label>
                        <input
                          id={`ob-fi-${f.localKey}`}
                          className="ob-input"
                          placeholder="जैसे: ट्यूबवेल / नहर"
                          value={f.irrigationSource}
                          onChange={(e) => updateFieldRow(f.localKey, "irrigationSource", e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button type="button" className="ob-add-field-btn" onClick={addFieldRow}>
                  <Plus size={16} /> एक और खेत जोड़ें
                </button>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
                <button type="submit" className="ob-btn ob-btn-primary" disabled={saving}>
                  {saving ? "सेव हो रहा है..." : "आगे बढ़ें"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 5: CURRENT CROP STATUS */}
          {currentStep === 5 && (
            <div className="ob-step-body">
              <div className="ob-step-head">
                <div className="ob-step-icon"><Sprout size={24} /></div>
                <div>
                  <h2>क्या आपके खेत में अभी कोई फसल लगी हुई है?</h2>
                  <p>इसके अनुसार हम आपका फसल कैलेंडर और सलाह तैयार करेंगे।</p>
                </div>
              </div>

              <div className="ob-choice-grid">
                <button
                  type="button"
                  className={`ob-choice-card ${hasCurrentCrop === true ? "selected" : ""}`}
                  onClick={() => submitStep5(true)}
                  disabled={saving}
                >
                  <div className="ob-choice-icon"><Sprout size={26} /></div>
                  <strong>हाँ, फसल लगी है।</strong>
                  <span>मैं अपनी वर्तमान फसल और बुवाई की तारीख दर्ज करूँगा</span>
                </button>

                <button
                  type="button"
                  className={`ob-choice-card ${hasCurrentCrop === false ? "selected" : ""}`}
                  onClick={() => submitStep5(false)}
                  disabled={saving}
                >
                  <div className="ob-choice-icon neutral"><Layers size={26} /></div>
                  <strong>नहीं, अभी खेत खाली है।</strong>
                  <span>फसल विवरण छोड़ें और समीक्षा व डैशबोर्ड पर आगे बढ़ें</span>
                </button>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: CROP SELECTION */}
          {currentStep === 6 && (
            <form
              className="ob-step-body"
              onSubmit={(e) => {
                e.preventDefault();
                submitStep6();
              }}
              noValidate
            >
              <div className="ob-step-head">
                <div className="ob-step-icon"><Sprout size={24} /></div>
                <div>
                  <h2>फसल का चयन करें</h2>
                  <p>खेत में लगी मुख्य फसल, किस्म और क्षेत्रफल चुनें।</p>
                </div>
              </div>

              <div className="ob-row-2">
                <div className="ob-field">
                  <label htmlFor="ob-crop">फसल का नाम *</label>
                  <select
                    id="ob-crop"
                    className="ob-select"
                    value={selectedCrop}
                    onChange={(e) => {
                      setSelectedCrop(e.target.value);
                      setCropVariety("");
                      setStepError("");
                    }}
                    disabled={saving}
                  >
                    <option value="">फसल चुनें</option>
                    {cropListOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-variety">फसल किस्म / वैरायटी (वैकल्पिक)</label>
                  <input
                    id="ob-variety"
                    list="ob-variety-list"
                    className="ob-input"
                    placeholder="जैसे: लोकवन / ऊटी"
                    value={cropVariety}
                    onChange={(e) => setCropVariety(e.target.value)}
                    disabled={saving}
                  />
                  <datalist id="ob-variety-list">
                    {varietyOptions.map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="ob-row-2">
                <div className="ob-field">
                  <label htmlFor="ob-crop-field">खेत चुनें *</label>
                  <select
                    id="ob-crop-field"
                    className="ob-select"
                    value={selectedFieldId}
                    onChange={(e) => { setSelectedFieldId(e.target.value); setStepError(""); }}
                    disabled={saving}
                  >
                    <option value="">खेत चुनें</option>
                    {fields.map((f) => {
                      const avail = getFieldAvailableAcres(f._id);
                      return (
                        <option key={f._id} value={f._id}>
                          {f.name} ({formatArea(avail, landUnit)} उपलब्ध)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-crop-area">फसल क्षेत्रफल ({getAreaUnitLabel(landUnit)}) *</label>
                  <input
                    id="ob-crop-area"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    className="ob-input"
                    placeholder="जैसे: 2.5"
                    value={cropArea}
                    onChange={(e) => { setCropArea(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
                <button type="submit" className="ob-btn ob-btn-primary" disabled={saving}>
                  {saving ? "सेव हो रहा है..." : "आगे बढ़ें"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 7: SOWING DETAILS */}
          {currentStep === 7 && (
            <form
              className="ob-step-body"
              onSubmit={(e) => {
                e.preventDefault();
                submitStep7();
              }}
              noValidate
            >
              <div className="ob-step-head">
                <div className="ob-step-icon"><CalendarDays size={24} /></div>
                <div>
                  <h2>बुवाई का विवरण ({selectedCrop})</h2>
                  <p>सही सिंचाई और खाद समय-सारणी के लिए बुवाई की तारीख दर्ज करें।</p>
                </div>
              </div>

              <div className="ob-field">
                <label htmlFor="ob-sowing-date">बुवाई की तारीख *</label>
                <div className="ob-input-icon">
                  <CalendarDays size={17} />
                  <input
                    id="ob-sowing-date"
                    type="date"
                    value={sowingDate}
                    onChange={(e) => { setSowingDate(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-row-2">
                <div className="ob-field">
                  <label htmlFor="ob-sow-field">खेत *</label>
                  <select
                    id="ob-sow-field"
                    className="ob-select"
                    value={selectedFieldId}
                    onChange={(e) => { setSelectedFieldId(e.target.value); setStepError(""); }}
                    disabled={saving}
                  >
                    <option value="">खेत चुनें</option>
                    {fields.map((f) => {
                      const avail = getFieldAvailableAcres(f._id);
                      return (
                        <option key={f._id} value={f._id}>
                          {f.name} ({formatArea(avail, landUnit)} उपलब्ध)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="ob-field">
                  <label htmlFor="ob-sow-area">फसल क्षेत्रफल ({getAreaUnitLabel(landUnit)}) *</label>
                  <input
                    id="ob-sow-area"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    className="ob-input"
                    value={cropArea}
                    onChange={(e) => { setCropArea(e.target.value); setStepError(""); }}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
                <button type="submit" className="ob-btn ob-btn-primary" disabled={saving}>
                  {saving ? "सेव हो रहा है..." : "समीक्षा करें"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 8: REVIEW & CONFIRMATION */}
          {currentStep === 8 && (
            <div className="ob-step-body">
              <div className="ob-step-head">
                <div className="ob-step-icon"><CheckCircle2 size={24} /></div>
                <div>
                  <h2>जानकारी की समीक्षा करें</h2>
                  <p>ऑनबोर्डिंग पूर्ण करने से पहले अपनी सभी जानकारी जांच लें।</p>
                </div>
              </div>

              <div className="ob-review-grid">
                <div className="ob-review-box">
                  <div className="ob-review-head">
                    <strong>व्यक्तिगत विवरण</strong>
                    <button type="button" className="ob-edit-link" onClick={() => jumpToStep(2)}>
                      <Edit3 size={14} /> बदलें
                    </button>
                  </div>
                  <p>नाम: <strong>{name}</strong></p>
                  <p>मोबाइल: <strong>{mobile}</strong></p>
                  <p>ईमेल: <strong>{email}</strong></p>
                </div>

                <div className="ob-review-box">
                  <div className="ob-review-head">
                    <strong>स्थान विवरण</strong>
                    <button type="button" className="ob-edit-link" onClick={() => jumpToStep(3)}>
                      <Edit3 size={14} /> बदलें
                    </button>
                  </div>
                  <p>राज्य: <strong>{stateName}</strong></p>
                  <p>जिला: <strong>{resolvedDistrict}</strong></p>
                  <p>गाँव / स्थान: <strong>{village} ({locationText})</strong></p>
                </div>

                <div className="ob-review-box">
                  <div className="ob-review-head">
                    <strong>भूमि व खेत ({fields.length})</strong>
                    <button type="button" className="ob-edit-link" onClick={() => jumpToStep(4)}>
                      <Edit3 size={14} /> बदलें
                    </button>
                  </div>
                  <p>कुल भूमि: <strong>{landArea} {getAreaUnitLabel(landUnit)}</strong></p>
                  {fields.map((f, idx) => (
                    <p key={f.localKey} className="ob-review-sub">
                      • {f.name || `खेत ${idx + 1}`}: {f.area} {getAreaUnitLabel(landUnit)} ({f.location})
                    </p>
                  ))}
                </div>

                <div className="ob-review-box">
                  <div className="ob-review-head">
                    <strong>वर्तमान फसल</strong>
                    <button
                      type="button"
                      className="ob-edit-link"
                      onClick={() => jumpToStep(hasCurrentCrop ? 6 : 5)}
                    >
                      <Edit3 size={14} /> बदलें
                    </button>
                  </div>
                  {hasCurrentCrop ? (
                    <>
                      <p>फसल: <strong>{selectedCrop}{cropVariety ? ` (${cropVariety})` : ""}</strong></p>
                      <p>खेत: <strong>{fields.find((f) => String(f._id) === String(selectedFieldId))?.name || "—"}</strong></p>
                      <p>क्षेत्रफल व बुवाई: <strong>{cropArea} {getAreaUnitLabel(landUnit)} • {sowingDate}</strong></p>
                    </>
                  ) : (
                    <p><strong>खेत अभी खाली है (कोई फसल नहीं लगी)</strong></p>
                  )}
                </div>
              </div>

              <div className="ob-actions">
                <button type="button" className="ob-btn ob-btn-outline" onClick={handleBack} disabled={saving}>
                  <ArrowLeft size={17} /> पीछे
                </button>
                <button
                  type="button"
                  className="ob-btn ob-btn-primary"
                  onClick={submitStep8Complete}
                  disabled={saving}
                >
                  {saving ? "पूर्ण हो रहा है..." : "सबमिट करें और पूर्ण करें"}
                  <CheckCircle2 size={17} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 9: COMPLETION SCREEN */}
          {currentStep === 9 && (
            <div className="ob-complete-box">
              <div className="ob-complete-badge">
                <CheckCircle2 size={42} />
              </div>
              <h2>बधाई हो, {name || "किसान"} जी! 🎉</h2>
              <p>
                आपका FarmWise खाता, खेत ({fields.length}) और कृषि प्रोफ़ाइल सफलतापूर्वक सहेजे जा चुके हैं।
              </p>
              <button
                type="button"
                className="ob-btn ob-btn-primary"
                onClick={() => navigate("/", { replace: true })}
              >
                डैशबोर्ड पर जाएँ
                <ArrowRight size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Onboarding;
