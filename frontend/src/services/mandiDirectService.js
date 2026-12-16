// Direct browser fallback for data.gov.in AGMARKNET API.
// Useful when overseas serverless functions (US region) are geo-throttled or time out
// reaching api.data.gov.in, since Indian users' browsers reach data.gov.in in ~1-2s
// and data.gov.in permits CORS (Access-Control-Allow-Origin: *).

const DATA_GOV_MANDI_URL =
  "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";

const FALLBACK_PUBLIC_KEY =
  "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b";

const parseMandiPrice = (value) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const parseArrivalDate = (rawDate) => {
  if (!rawDate) return null;
  const text = String(rawDate).trim();
  const dmyMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return parsed.toISOString();
    }
    return null;
  }
  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
};

const normalizeRecord = (record) => {
  if (!record) return null;
  return {
    id: `${record.state || ""}|${record.district || ""}|${record.market || ""}|${record.commodity || ""}`,
    state: record.state || null,
    district: record.district || null,
    market: record.market || null,
    crop: record.commodity || null,
    variety: record.variety || null,
    grade: record.grade || null,
    minPrice: parseMandiPrice(record.min_price),
    maxPrice: parseMandiPrice(record.max_price),
    modalPrice: parseMandiPrice(record.modal_price),
    arrivalDate: parseArrivalDate(record.arrival_date),
  };
};

export async function fetchMandiDirectFromDataGov(filters = {}, limit = 100) {
  const apiKey = (import.meta.env?.VITE_MANDI_API_KEY || FALLBACK_PUBLIC_KEY).trim();
  const params = new URLSearchParams({
    "api-key": apiKey,
    format: "json",
    limit: String(limit),
    offset: "0",
  });
  if (filters.state) params.set("filters[state]", filters.state);
  if (filters.district) params.set("filters[district]", filters.district);
  if (filters.market) params.set("filters[market]", filters.market);
  if (filters.commodity) params.set("filters[commodity]", filters.commodity);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${DATA_GOV_MANDI_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Direct data.gov.in error (${res.status})`);
    }
    const payload = await res.json();
    if (!payload || payload.status !== "ok") {
      throw new Error("Invalid data.gov.in response");
    }
    const normalized = (Array.isArray(payload.records) ? payload.records : [])
      .map(normalizeRecord)
      .filter(Boolean);
    const parsedTotal = Number(payload.total);
    return {
      success: true,
      data: normalized,
      meta: {
        total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : normalized.length,
        count: normalized.length,
        source: "data.gov.in (Live Direct)",
        updatedDate: payload.updated_date || new Date().toISOString(),
        stale: false,
        direct: true,
        filters,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
