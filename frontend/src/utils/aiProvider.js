const STORAGE_KEY = "farmwise_ai_provider";

export const getSavedAiProvider = () => {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === "gemini" || val === "nvidia" || val === "auto" ? val : "auto";
  } catch {
    return "auto";
  }
};

export const saveAiProvider = (provider) => {
  try {
    localStorage.setItem(STORAGE_KEY, provider);
  } catch {
    // ignore storage errors
  }
};

export const formatAiProviderLabel = (providerUsed, fallbackUsed = false) => {
  if (!providerUsed) return "";
  const name = providerUsed === "nvidia" ? "Krishi Smart" : "Krishi Pro";
  return fallbackUsed ? `${name} (ऑटो बैकअप)` : name;
};
