export const AREA_UNITS = {
  acre: {
    key: "acre",
    labelHi: "एकड़",
    factorFromAcre: 1,
  },
  bigha: {
    key: "bigha",
    labelHi: "बीघा",
    factorFromAcre: 1.6,
  },
  hectare: {
    key: "hectare",
    labelHi: "हेक्टेयर",
    factorFromAcre: 0.40468564,
  },
};

export function normalizeAreaUnit(unit) {
  return AREA_UNITS[unit] ? unit : "acre";
}

export function getAreaUnitLabel(unit = "acre") {
  return AREA_UNITS[normalizeAreaUnit(unit)].labelHi;
}

export function convertAreaFromAcres(acres, unit = "acre") {
  const num = Number(acres || 0);
  if (!Number.isFinite(num)) return 0;
  const { factorFromAcre } = AREA_UNITS[normalizeAreaUnit(unit)];
  return num * factorFromAcre;
}

export function convertAreaToAcres(value, unit = "acre") {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  const { factorFromAcre } = AREA_UNITS[normalizeAreaUnit(unit)];
  return num / factorFromAcre;
}

export function formatArea(acres, unit = "acre", decimals = 1) {
  const converted = convertAreaFromAcres(acres, unit);
  return `${converted.toFixed(decimals)} ${getAreaUnitLabel(unit)}`;
}
