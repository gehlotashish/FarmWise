export const ONBOARDING_STEPS = [
  { step: 1, key: "verify", label: "ईमेल सत्यापन", title: "ईमेल सत्यापन" },
  { step: 2, key: "personal", label: "व्यक्तिगत विवरण", title: "व्यक्तिगत जानकारी" },
  { step: 3, key: "location", label: "स्थान विवरण", title: "स्थान की जानकारी" },
  { step: 4, key: "farm", label: "खेत विवरण", title: "खेत और भूमि विवरण" },
  { step: 5, key: "crop-status", label: "फसल स्थिति", title: "वर्तमान फसल स्थिति" },
  { step: 6, key: "crop-select", label: "फसल चयन", title: "फसल का चयन" },
  { step: 7, key: "sowing", label: "बुवाई विवरण", title: "बुवाई का विवरण" },
  { step: 8, key: "review", label: "समीक्षा", title: "जानकारी की समीक्षा" },
  { step: 9, key: "complete", label: "पूर्ण", title: "ऑनबोर्डिंग पूर्ण" },
];

export const CROP_VARIETY_SUGGESTIONS = {
  "गेहूँ": ["लोकवन (Lok-1)", "GW-322", "HD-2967", "MP-3288 (शरबती)", "HI-1544 (पूर्णा)"],
  "चना": ["JG-11", "JG-16", "काबुली (काक-2)", "विशाल", "RVG-202"],
  "सोयाबीन": ["JS-9560", "JS-335", "JS-2029", "NRC-138", "RVS-2001-4"],
  "सरसों": ["पूसा बोल्ड", "RH-749", "वरुणा", "गिरिराज"],
  "लहसुन": ["ऊटी (Ooty)", "यमुना सफेद (G-1)", "जी-282", "देशी रियावन"],
  "प्याज": ["नासिक लाल (N-53)", "भीमा सुपर", "एग्रीफाउंड डार्क रेड"],
  "धान": ["बासमती 1121", "पूसा-44", "MTU-1010", "स्वर्णा", "IR-64"],
  "मक्का": ["HQPM-1", "DHM-117", "बायो-9681", "गंगा-11"],
};

export function hasPersonalDetails(farmer) {
  return Boolean(
    farmer?.name?.trim()?.length >= 2 &&
    /^[6-9]\d{9}$/.test(String(farmer?.mobile || "").trim())
  );
}

export function hasLocationDetails(farmer) {
  return Boolean(
    farmer?.state?.trim() &&
    farmer?.district?.trim() &&
    farmer?.village?.trim()
  );
}

export function hasFarmDetails(farmer, fields = []) {
  return Boolean(
    Number(farmer?.landArea || 0) > 0 &&
    Number(farmer?.numberOfFields || 0) >= 1 &&
    Array.isArray(fields) &&
    fields.length >= 1
  );
}

export function hasCropDecision(farmer) {
  return farmer?.hasCurrentCrop === true || farmer?.hasCurrentCrop === false;
}

export function hasSowingCompleted(farmer, crops = []) {
  if (farmer?.hasCurrentCrop === false) return true;
  if (farmer?.hasCurrentCrop === true) {
    return Boolean(farmer?.currentCrop && Array.isArray(crops) && crops.length >= 1);
  }
  return false;
}

/**
 * Compute highest step the user is allowed to visit based on completed backend data.
 */
export function computeMaxAllowedStep(farmer, fields = [], crops = []) {
  if (!hasPersonalDetails(farmer)) return 2;
  if (!hasLocationDetails(farmer)) return 3;
  if (!hasFarmDetails(farmer, fields)) return 4;
  if (!hasCropDecision(farmer)) return 5;
  if (farmer.hasCurrentCrop === false) return 8;
  if (!farmer.currentCrop) return 6;
  if (!hasSowingCompleted(farmer, crops)) return 7;
  return 8;
}

/**
 * Determine which step to resume at when opening onboarding or returning after browser close.
 */
export function resolveResumeStep(farmer, fields = [], crops = []) {
  if (farmer?.profileCompleted) return 9;
  const maxAllowed = computeMaxAllowedStep(farmer, fields, crops);
  const saved = Number(farmer?.onboardingStep || 2);
  if (farmer?.hasCurrentCrop === false && (saved === 6 || saved === 7)) {
    return 8;
  }
  if (saved >= 2 && saved <= maxAllowed) {
    return saved;
  }
  return maxAllowed;
}
