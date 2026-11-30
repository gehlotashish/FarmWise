import garlicImg from "../../assets/crops/garlic.jpg";
import wheatImg from "../../assets/crops/wheat.jpg";
import soybeanImg from "../../assets/crops/soybean.jpg";
import mustardImg from "../../assets/crops/mustard.jpg";

const CROP_IMAGE_MAP = [
  { keywords: ["लहसुन", "garlic"], image: garlicImg, emoji: "🧄" },
  { keywords: ["गेहूँ", "गेहूं", "wheat"], image: wheatImg, emoji: "🌾" },
  { keywords: ["सोयाबीन", "soybean", "soya"], image: soybeanImg, emoji: "🌱" },
  { keywords: ["सरसों", "mustard"], image: mustardImg, emoji: "🌼" },
];

export function getCropThumbnail(cropName = "") {
  const normalized = String(cropName).trim().toLowerCase();
  const match = CROP_IMAGE_MAP.find((entry) =>
    entry.keywords.some((kw) => normalized.includes(kw))
  );
  return match ? match.image : wheatImg;
}

export function getCropFallbackEmoji(cropName = "") {
  const normalized = String(cropName).trim().toLowerCase();
  const match = CROP_IMAGE_MAP.find((entry) =>
    entry.keywords.some((kw) => normalized.includes(kw))
  );
  return match ? match.emoji : "🌾";
}
