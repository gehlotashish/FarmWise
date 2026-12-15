import garlicImg from "../../assets/crops/garlic.jpg";
import wheatImg from "../../assets/crops/wheat.jpg";
import soybeanImg from "../../assets/crops/soybean.jpg";
import mustardImg from "../../assets/crops/mustard.jpg";
import onionImg from "../../assets/crops/onion.jpg";
import gramImg from "../../assets/crops/gram.jpg";
import paddyImg from "../../assets/crops/paddy.jpg";
import maizeImg from "../../assets/crops/maize.jpg";
import pulsesImg from "../../assets/crops/pulses.jpg";
import vegetablesImg from "../../assets/crops/vegetables.jpg";

const CROP_IMAGE_MAP = [
  { keywords: ["प्याज", "onion", "pyaj", "pyaz"], image: onionImg, emoji: "🧅" },
  { keywords: ["लहसुन", "garlic", "lahsun"], image: garlicImg, emoji: "🧄" },
  { keywords: ["गेहूँ", "गेहूं", "wheat", "gehu"], image: wheatImg, emoji: "🌾" },
  { keywords: ["सोयाबीन", "soybean", "soyabean", "soya"], image: soybeanImg, emoji: "🌱" },
  { keywords: ["सरसों", "mustard", "sarson"], image: mustardImg, emoji: "🌼" },
  { keywords: ["चना", "gram", "bengal gram", "chickpea", "chana"], image: gramImg, emoji: "🫘" },
  { keywords: ["धान", "चावल", "paddy", "rice", "dhan"], image: paddyImg, emoji: "🌾" },
  { keywords: ["मक्का", "भुट्टा", "maize", "corn", "makka"], image: maizeImg, emoji: "🌽" },
  { keywords: ["अरहर", "तूर", "तुअर", "उड़द", "मूंग", "मसूर", "दाल", "arhar", "tur", "moong", "urad", "lentil", "masur", "pulse"], image: pulsesImg, emoji: "🫘" },
  { keywords: ["सब्जियाँ", "सब्जी", "टमाटर", "आलू", "भिंडी", "मिर्च", "vegetable", "tomato", "potato", "okra", "chilli"], image: vegetablesImg, emoji: "🥬" },
];

export function getCropThumbnail(cropName = "") {
  const normalized = String(cropName).trim().toLowerCase();
  const match = CROP_IMAGE_MAP.find((entry) =>
    entry.keywords.some((kw) => normalized.includes(kw))
  );
  return match ? match.image : soybeanImg;
}

export function getCropFallbackEmoji(cropName = "") {
  const normalized = String(cropName).trim().toLowerCase();
  const match = CROP_IMAGE_MAP.find((entry) =>
    entry.keywords.some((kw) => normalized.includes(kw))
  );
  return match ? match.emoji : "🌱";
}
