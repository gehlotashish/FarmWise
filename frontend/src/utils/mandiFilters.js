const STATE_ALIASES = {
  "मध्य प्रदेश": "Madhya Pradesh",
  "madhya pradesh": "Madhya Pradesh",
  "mp": "Madhya Pradesh",
  "उत्तर प्रदेश": "Uttar Pradesh",
  "uttar pradesh": "Uttar Pradesh",
  "महाराष्ट्र": "Maharashtra",
  "maharashtra": "Maharashtra",
  "राजस्थान": "Rajasthan",
  "rajasthan": "Rajasthan",
  "गुजरात": "Gujarat",
  "gujarat": "Gujarat",
  "पंजाब": "Punjab",
  "punjab": "Punjab",
  "हरियाणा": "Haryana",
  "haryana": "Haryana",
  "बिहार": "Bihar",
  "bihar": "Bihar",
  "छत्तीसगढ़": "Chhattisgarh",
  "chhattisgarh": "Chhattisgarh",
};

const DISTRICT_ALIASES = {
  "इंदौर": "Indore",
  "indore": "Indore",
  "उज्जैन": "Ujjain",
  "ujjain": "Ujjain",
  "देवास": "Dewas",
  "dewas": "Dewas",
  "धार": "Dhar",
  "dhar": "Dhar",
  "भोपाल": "Bhopal",
  "bhopal": "Bhopal",
  "सीहोर": "Sehore",
  "sehore": "Sehore",
  "रतलाम": "Ratlam",
  "ratlam": "Ratlam",
  "मंदसौर": "Mandsaur",
  "mandsaur": "Mandsaur",
  "नीमच": "Neemuch",
  "neemuch": "Neemuch",
  "सागर": "Sagar",
  "sagar": "Sagar",
  "जबलपुर": "Jabalpur",
  "jabalpur": "Jabalpur",
  "ग्वालियर": "Gwalior",
  "gwalior": "Gwalior",
};

export function normalizeMandiStateName(rawState) {
  const key = String(rawState || "").trim().toLowerCase();
  if (!key) return "";
  return STATE_ALIASES[key] || String(rawState).trim();
}

export function normalizeMandiDistrictName(rawDistrict) {
  const key = String(rawDistrict || "").trim().toLowerCase();
  if (!key) return "";
  return DISTRICT_ALIASES[key] || String(rawDistrict).trim();
}
