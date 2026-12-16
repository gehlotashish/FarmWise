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
import cottonImg from "../../assets/crops/cotton.jpg";
import jaggeryImg from "../../assets/crops/jaggery.jpg";

const CROP_IMAGE_MAP = [
  { keywords: ["प्याज", "onion", "pyaj", "pyaz"], image: onionImg, emoji: "🧅" },
  { keywords: ["लहसुन", "garlic", "lahsun"], image: garlicImg, emoji: "🧄" },
  { keywords: ["गुड़", "गन्ना", "gur", "jaggery", "sugarcane", "ganna"], image: jaggeryImg, emoji: "🍯" },
  { keywords: ["कपास", "cotton", "kapas"], image: cottonImg, emoji: "☁️" },
  { keywords: ["गेहूँ", "गेहूं", "wheat", "gehu", "lokwan"], image: wheatImg, emoji: "🌾" },
  { keywords: ["सोयाबीन", "soybean", "soyabean", "soya"], image: soybeanImg, emoji: "🌱" },
  { keywords: ["सरसों", "mustard", "sarson", "rai", "rapeseed"], image: mustardImg, emoji: "🌼" },
  { keywords: ["चना", "gram", "bengal gram", "chickpea", "chana", "kabuli"], image: gramImg, emoji: "🫘" },
  { keywords: ["धान", "चावल", "paddy", "rice", "dhan", "basmati"], image: paddyImg, emoji: "🌾" },
  { keywords: ["मक्का", "भुट्टा", "maize", "corn", "makka"], image: maizeImg, emoji: "🌽" },
  { keywords: ["अरहर", "तूर", "तुअर", "उड़द", "मूंग", "मसूर", "दाल", "arhar", "tur", "moong", "urad", "lentil", "masur", "pulse", "black gram", "green gram"], image: pulsesImg, emoji: "🫘" },
  {
    keywords: [
      "सब्जियाँ", "सब्जी", "टमाटर", "आलू", "भिंडी", "मिर्च", "गोभी", "फूलगोभी", "पत्तागोभी", "बैंगन", "पालक", "मटर", "गाजर", "मूली", "लौकी", "अदरक", "धनिया",
      "vegetable", "tomato", "potato", "okra", "bhindi", "ladyfinger", "chilli", "chili", "cauliflower", "cabbage", "brinjal", "spinach", "pea", "carrot", "radish", "gourd", "pumpkin", "ginger", "coriander", "methi"
    ],
    image: vegetablesImg,
    emoji: "🥬",
  },
];

export function getCropAsset(cropName = "") {
  const normalized = String(cropName).trim().toLowerCase();
  const match = CROP_IMAGE_MAP.find((entry) =>
    entry.keywords.some((kw) => normalized.includes(kw))
  );
  if (match) {
    return { image: match.image, emoji: match.emoji, matched: true };
  }
  return { image: soybeanImg, emoji: "🌾", matched: false };
}

export function getCropThumbnail(cropName = "") {
  return getCropAsset(cropName).image;
}

export function getCropFallbackEmoji(cropName = "") {
  return getCropAsset(cropName).emoji;
}
