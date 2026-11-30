import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { pathToFileURL } from 'url';
import TaskConfig from '../src/models/TaskConfig.js';
import CropConfig from '../src/models/CropConfig.js';

// Crop configurations from old hardcoded cropConfig.js
const cropConfigs = [
  {
    cropName: 'गेहूँ',
    duration: { min: 120, max: 150, average: 135 },
    costPerAcre: 18000,
    yieldPerAcre: 18,
    pricePerQuintal: 2425,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 15, description: 'बीज अंकुरण' },
      { name: 'कल्ले निकलना', startDay: 16, endDay: 30, description: 'कल्ले निकलना' },
      { name: 'तना विकास', startDay: 31, endDay: 60, description: 'तना विकास' },
      { name: 'बालियाँ निकलना', startDay: 61, endDay: 90, description: 'बालियाँ निकलना' },
      { name: 'दाना भरना', startDay: 91, endDay: 115, description: 'दाना भरना' },
      { name: 'पकना / कटाई के लिए तैयार', startDay: 116, endDay: 150, description: 'पकना / कटाई के लिए तैयार' }
    ],
    icon: '🌾',
    season: { sowingStart: 'October', sowingEnd: 'November', harvestStart: 'March', harvestEnd: 'April' },
    isActive: true
  },
  {
    cropName: 'चना',
    duration: { min: 90, max: 120, average: 105 },
    costPerAcre: 15000,
    yieldPerAcre: 9,
    pricePerQuintal: 5650,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 11, endDay: 35, description: 'पत्तियों और तनों का विकास' },
      { name: 'फूलना', startDay: 36, endDay: 60, description: 'फूलों का आना' },
      { name: 'फली बनना', startDay: 61, endDay: 85, description: 'फलियों का निर्माण' },
      { name: 'पकना', startDay: 86, endDay: 105, description: 'फसल पकना' },
      { name: 'कटाई', startDay: 106, endDay: 120, description: 'फसल कटाई' }
    ],
    icon: '🫘',
    season: { sowingStart: 'October', sowingEnd: 'November', harvestStart: 'February', harvestEnd: 'March' },
    isActive: true
  },
  {
    cropName: 'धान',
    duration: { min: 120, max: 150, average: 135 },
    costPerAcre: 22000,
    yieldPerAcre: 22,
    pricePerQuintal: 2300,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 15, description: 'बीज अंकुरण' },
      { name: 'रोपाई/स्थापना', startDay: 16, endDay: 30, description: 'पौध रोपाई' },
      { name: 'वनस्पतिक वृद्धि', startDay: 31, endDay: 60, description: 'तनों और पत्तियों का विकास' },
      { name: 'फूलना', startDay: 61, endDay: 85, description: 'फूलों का आना' },
      { name: 'दूधिया अवस्था', startDay: 86, endDay: 110, description: 'दानों में दूध भरना' },
      { name: 'पकना', startDay: 111, endDay: 150, description: 'फसल पकना / कटाई के लिए तैयार' }
    ],
    icon: '🌾',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'October', harvestEnd: 'November' },
    isActive: true
  },
  {
    cropName: 'मक्का',
    duration: { min: 90, max: 110, average: 100 },
    costPerAcre: 15000,
    yieldPerAcre: 22,
    pricePerQuintal: 2225,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 11, endDay: 35, description: 'पत्तियों और तनों का विकास' },
      { name: 'तना विकास', startDay: 36, endDay: 55, description: 'तने का विकास' },
      { name: 'फूलना (टेसलिंग)', startDay: 56, endDay: 70, description: 'नर और मादा फूल' },
      { name: 'दाना भरना', startDay: 71, endDay: 90, description: 'भुट्टे में दाना भरना' },
      { name: 'पकना', startDay: 91, endDay: 110, description: 'फसल पकना / कटाई के लिए तैयार' }
    ],
    icon: '🌽',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'September', harvestEnd: 'October' },
    isActive: true
  },
  {
    cropName: 'सोयाबीन',
    duration: { min: 90, max: 110, average: 100 },
    costPerAcre: 14000,
    yieldPerAcre: 10,
    pricePerQuintal: 4892,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'पत्रियों का विकास', startDay: 11, endDay: 20, description: 'पत्रियों का विकास' },
      { name: 'वृद्धि अवस्था', startDay: 21, endDay: 40, description: 'वृद्धि अवस्था' },
      { name: 'फूलना', startDay: 41, endDay: 60, description: 'फूलना' },
      { name: 'फली निर्माण', startDay: 61, endDay: 80, description: 'फली निर्माण' },
      { name: 'पकना / कटाई के लिए तैयार', startDay: 81, endDay: 110, description: 'पकना / कटाई के लिए तैयार' }
    ],
    icon: '🌱',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'September', harvestEnd: 'October' },
    isActive: true
  },
  {
    cropName: 'सरसों',
    duration: { min: 110, max: 140, average: 125 },
    costPerAcre: 12000,
    yieldPerAcre: 9,
    pricePerQuintal: 5950,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'प्रारंभिक वृद्धि', startDay: 11, endDay: 25, description: 'प्रारंभिक वृद्धि' },
      { name: 'हैंगपुड़ा विकास', startDay: 26, endDay: 50, description: 'हैंगपुड़ा विकास' },
      { name: 'फूलना और pod formation', startDay: 51, endDay: 80, description: 'फूलना और फली निर्माण' },
      { name: 'बीज विकास', startDay: 81, endDay: 100, description: 'बीज विकास' },
      { name: 'पकना / कटाई के लिए तैयार', startDay: 101, endDay: 140, description: 'पकना / कटाई के लिए तैयार' }
    ],
    icon: '🌼',
    season: { sowingStart: 'October', sowingEnd: 'November', harvestStart: 'February', harvestEnd: 'March' },
    isActive: true
  },
  {
    cropName: 'लहसुन',
    duration: { min: 130, max: 150, average: 140 },
    costPerAcre: 55000,
    yieldPerAcre: 40,
    pricePerQuintal: 6000,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 15, description: 'कली अंकुरण' },
      { name: 'जड़ विकास', startDay: 16, endDay: 30, description: 'जड़ विकास' },
      { name: 'पत्तियों का विकास', startDay: 31, endDay: 60, description: 'पत्तियों का विकास' },
      { name: 'बुल्ब निर्माण', startDay: 61, endDay: 90, description: 'बुल्ब निर्माण' },
      { name: 'बुल्ब परिपक्वता', startDay: 91, endDay: 120, description: 'बुल्ब परिपक्वता' },
      { name: 'पकना / कटाई के लिए तैयार', startDay: 121, endDay: 150, description: 'पकना / कटाई के लिए तैयार' }
    ],
    icon: '🧄',
    season: { sowingStart: 'October', sowingEnd: 'November', harvestStart: 'March', harvestEnd: 'April' },
    isActive: true
  },
  {
    cropName: 'अरहर',
    duration: { min: 150, max: 180, average: 165 },
    costPerAcre: 14000,
    yieldPerAcre: 9,
    pricePerQuintal: 7550,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 11, endDay: 50, description: 'पत्तियों और तनों का विकास' },
      { name: 'फूलना', startDay: 51, endDay: 90, description: 'फूलों का आना' },
      { name: 'फलियां निर्माण', startDay: 91, endDay: 130, description: 'फलियों का निर्माण' },
      { name: 'पकना', startDay: 131, endDay: 165, description: 'फसल पकना' },
      { name: 'कटाई', startDay: 166, endDay: 180, description: 'फसल कटाई' }
    ],
    icon: '🌱',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'January', harvestEnd: 'February' },
    isActive: true
  },
  {
    cropName: 'उड़द',
    duration: { min: 70, max: 90, average: 80 },
    costPerAcre: 12000,
    yieldPerAcre: 7,
    pricePerQuintal: 7400,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 7, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 8, endDay: 25, description: 'पत्तियों और तनों का विकास' },
      { name: 'फूलना', startDay: 26, endDay: 45, description: 'फूलों का आना' },
      { name: 'फलियां निर्माण', startDay: 46, endDay: 65, description: 'फलियों का निर्माण' },
      { name: 'पकना', startDay: 66, endDay: 80, description: 'फसल पकना' },
      { name: 'कटाई', startDay: 81, endDay: 90, description: 'फसल कटाई' }
    ],
    icon: '🌱',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'September', harvestEnd: 'October' },
    isActive: true
  },
  {
    cropName: 'मूंग',
    duration: { min: 60, max: 75, average: 67 },
    costPerAcre: 12000,
    yieldPerAcre: 6,
    pricePerQuintal: 8682,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 7, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 8, endDay: 22, description: 'पत्तियों और तनों का विकास' },
      { name: 'फूलना', startDay: 23, endDay: 40, description: 'फूलों का आना' },
      { name: 'फली निर्माण', startDay: 41, endDay: 55, description: 'फलियों का निर्माण' },
      { name: 'पकना', startDay: 56, endDay: 67, description: 'फसल पकना' },
      { name: 'कटाई', startDay: 68, endDay: 75, description: 'फसल कटाई' }
    ],
    icon: '🌱',
    season: { sowingStart: 'June', sowingEnd: 'July', harvestStart: 'August', harvestEnd: 'September' },
    isActive: true
  },
  {
    cropName: 'प्याज',
    duration: { min: 120, max: 150, average: 135 },
    costPerAcre: 38000,
    yieldPerAcre: 85,
    pricePerQuintal: 1800,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 15, description: 'बीज अंकुरण' },
      { name: 'रोपाई', startDay: 16, endDay: 45, description: 'पौध रोपाई' },
      { name: 'वनस्पतिक वृद्धि', startDay: 46, endDay: 80, description: 'पत्तियों का विकास' },
      { name: 'बल्ब निर्माण', startDay: 81, endDay: 110, description: 'प्याज का निर्माण' },
      { name: 'परिपक्वता', startDay: 111, endDay: 135, description: 'प्याज की परिपक्वता' },
      { name: 'कटाई', startDay: 136, endDay: 150, description: 'फसल कटाई' }
    ],
    icon: '🧅',
    season: { sowingStart: 'October', sowingEnd: 'November', harvestStart: 'March', harvestEnd: 'April' },
    isActive: true
  },
  {
    cropName: 'सब्जियाँ',
    duration: { min: 60, max: 90, average: 75 },
    costPerAcre: 26000,
    yieldPerAcre: 70,
    pricePerQuintal: 1600,
    stages: [
      { name: 'अंकुरण', startDay: 0, endDay: 10, description: 'बीज अंकुरण' },
      { name: 'वनस्पतिक वृद्धि', startDay: 11, endDay: 30, description: 'पत्तियों और तनों का विकास' },
      { name: 'उत्पादन अवस्था', startDay: 31, endDay: 60, description: 'सब्जी उत्पादन' },
      { name: 'कटाई', startDay: 61, endDay: 90, description: 'सब्जी कटाई' }
    ],
    icon: '🥬',
    season: { sowingStart: 'Year-round', sowingEnd: '', harvestStart: '', harvestEnd: '' },
    isActive: true
  }
];

// Task configurations from old hardcoded taskConfig.js
const taskConfigs = [
  {
    cropName: 'गेहूँ',
    tasks: {
      inspection: [
        { id: 'wheat-check-soil-moisture', title: 'मिट्टी में नमी की जाँच करें', description: 'मिट्टी की नमी स्तर की जाँच करें ताकि फसल को आवश्यकता अनुसार पानी मिल सके।', type: 'inspection', startDay: 0, endDay: 2 },
        { id: 'wheat-monitor-germination', title: 'अंकुरण/उगने की स्थिति की निगरानी करें', description: 'दैनिक रूप से अंकुरण और फसल की वृद्धि की स्थिति की निगरानी करें।', type: 'inspection', startDay: 0, endDay: 5 },
        { id: 'wheat-check-initial-weeds', title: 'शुरुआती खरपतवार की जाँच करें', description: 'शुरुआती चरण में खरपतवार की उपस्थिति की जाँच करें।', type: 'weed', startDay: 0, endDay: 3 },
        { id: 'wheat-inspection-early', title: 'खेत का निरीक्षण करें', description: 'फसल की शुरुआती अवस्था में रोग और कीट के संकेत देखें।', type: 'inspection', startDay: 1, endDay: 10 },
        { id: 'wheat-inspection-mid', title: 'फसल निरीक्षण', description: 'फसल की बढ़वार और पत्तियों की स्थिति देखें।', type: 'inspection', startDay: 40, endDay: 50 },
        { id: 'wheat-pest-check', title: 'कीट एवं रोग जाँच', description: 'पत्तियों और तनों की स्थित का नियमित रूप से निरीक्षण करें।', type: 'pest', startDay: 70, endDay: 80 }
      ],
      water: [
        { id: 'wheat-water-early', title: 'हल्की सिंचाई करें', description: 'मिट्टी की नमी देखते हुए फसल को हल्का पानी दें।', type: 'water', startDay: 5, endDay: 15 },
        { id: 'wheat-water-stem', title: 'सिंचाई करें', description: 'स्टेम विकास के दौरान फसल को पर्याप्त पानी दें।', type: 'water', startDay: 45, endDay: 55 },
        { id: 'wheat-water-booting', title: 'सिंचाई करें', description: 'खास अवस्था के दौरान फसल को पर्याप्त पानी दें।', type: 'water', startDay: 75, endDay: 85 },
        { id: 'wheat-water-grain', title: 'सिंचाई करें', description: 'दाना भरने की अवस्था में फसल को पर्याप्त पानी दें।', type: 'water', startDay: 95, endDay: 105 }
      ],
      fertilizer: [
        { id: 'wheat-fertilizer-tillering', title: 'नाइट्रोजन खाद दें', description: 'कल्ले निकलने की अवस्था में फसल को नाइट्रोजन युक्त खाद दें।', type: 'fertilizer', startDay: 20, endDay: 30 },
        { id: 'wheat-fertilizer-stem', title: 'फॉस्फोरस खाद', description: 'जड़ विकास के लिए फॉस्फोरस आवश्यक है।', type: 'fertilizer', startDay: 50, endDay: 60 },
        { id: 'wheat-fertilizer-booting', title: 'पोटाश खाद', description: 'बाली विकास के लिए पोटाश दें।', type: 'fertilizer', startDay: 70, endDay: 80 }
      ],
      weed: [
        { id: 'wheat-weed-control', title: 'खरपतवार नियंत्रण', description: 'फसल में खरपतवार की उपस्थिति की पुष्टि करें और आवश्यक होने पर नियंत्रण उपाय करें।', type: 'weed', startDay: 25, endDay: 35 }
      ],
      pest: [
        { id: 'wheat-pest-check-2', title: 'कीट निगरानी', description: 'पत्तियों और तनों पर कीटों के लक्षण देखें।', type: 'pest', startDay: 70, endDay: 85 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'चना',
    tasks: {
      inspection: [
        { id: 'chana-check-germination', title: 'अंकुरण की जाँच करें', description: 'अंकुरण की स्थिति और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'chana-inspection-veg', title: 'वनस्पतिक अवस्था का निरीक्षण', description: 'पत्तियों और तनों की वृद्धि देखें।', type: 'inspection', startDay: 15, endDay: 35 },
        { id: 'chana-pest-check', title: 'कीट एवं रोग निगरानी', description: 'फली छेदक और अन्य कीटों की जाँच करें।', type: 'pest', startDay: 40, endDay: 85 }
      ],
      water: [
        { id: 'chana-water-early', title: 'हल्की सिंचाई', description: 'अंकुरण के बाद हल्की सिंचाई करें।', type: 'water', startDay: 10, endDay: 20 },
        { id: 'chana-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने के समय पर्याप्त नमी बनाए रखें।', type: 'water', startDay: 40, endDay: 60 },
        { id: 'chana-water-pod', title: 'फली भरने में सिंचाई', description: 'फली भरने की अवस्था में सिंचाई करें।', type: 'water', startDay: 65, endDay: 85 }
      ],
      fertilizer: [
        { id: 'chana-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय DAP/RSS खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'chana-fertilizer-rhizobium', title: 'राइजोबियम कल्चर', description: 'बीज उपचार के लिए राइजोबियम कल्चर उपयोग करें।', type: 'fertilizer', startDay: 0, endDay: 0 }
      ],
      weed: [
        { id: 'chana-weed-early', title: 'निराई-गुड़ाई', description: '20-25 दिन बाद निराई-गुड़ाई करें।', type: 'weed', startDay: 20, endDay: 30 }
      ],
      pest: [
        { id: 'chana-pod-borer', title: 'फली छेदक नियंत्रण', description: 'फली छेदक कीट के लक्षण दिखने पर नियंत्रण करें।', type: 'pest', startDay: 50, endDay: 80 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'धान',
    tasks: {
      inspection: [
        { id: 'dhan-check-germination', title: 'अंकुरण/रोपाई की जाँच', description: 'नर्सरी में अंकुरण या खेत में रोपाई की स्थिति देखें।', type: 'inspection', startDay: 0, endDay: 10 },
        { id: 'dhan-inspection-tillering', title: 'कल्ले निकलने की निगरानी', description: 'कल्ले निकलने की संख्या और स्वास्थ्य देखें।', type: 'inspection', startDay: 20, endDay: 40 },
        { id: 'dhan-pest-check', title: 'कीट-रोग निगरानी', description: 'तना छेदक, पत्ती लपेटक, ब्लास्ट रोग की जाँच करें।', type: 'pest', startDay: 30, endDay: 85 }
      ],
      water: [
        { id: 'dhan-water-transplant', title: 'रोपाई के बाद सिंचाई', description: 'रोपाई के तुरंत बाद खेत में 3-5 सेमी पानी रखें।', type: 'water', startDay: 0, endDay: 5 },
        { id: 'dhan-water-tillering', title: 'कल्ले अवस्था में पानी', description: 'कल्ले निकलने के समय खेत में पानी बनाए रखें।', type: 'water', startDay: 20, endDay: 40 },
        { id: 'dhan-water-flowering', title: 'फूल अवस्था में पानी', description: 'फूल आने और दूधिया अवस्था में पानी आवश्यक है।', type: 'water', startDay: 55, endDay: 90 }
      ],
      fertilizer: [
        { id: 'dhan-fertilizer-base', title: 'आधार खाद', description: 'रोपाई से पहले N-P-K आधार खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'dhan-fertilizer-tillering', title: 'कल्ले अवस्था में नाइट्रोजन', description: 'कल्ले निकलने के समय यूरिया दें।', type: 'fertilizer', startDay: 20, endDay: 35 },
        { id: 'dhan-fertilizer-panicle', title: 'बाली अवस्था में खाद', description: 'बाली निकलने से पहले खाद दें।', type: 'fertilizer', startDay: 50, endDay: 65 }
      ],
      weed: [
        { id: 'dhan-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: 'रोपाई के 15-20 दिन बाद खरपतवार नियंत्रण।', type: 'weed', startDay: 15, endDay: 25 },
        { id: 'dhan-weed-mid', title: 'मध्य अवस्था खरपतवार नियंत्रण', description: 'कल्ले अवस्था में खरपतवार हटाएं।', type: 'weed', startDay: 30, endDay: 45 }
      ],
      pest: [
        { id: 'dhan-stem-borer', title: 'तना छेदक नियंत्रण', description: 'तना छेदक के लक्षण दिखने पर नियंत्रण करें।', type: 'pest', startDay: 30, endDay: 70 },
        { id: 'dhan-blast', title: 'ब्लास्ट रोग नियंत्रण', description: 'ब्लास्ट रोग के लक्षण दिखने पर फफूंदनाशक छिड़कें।', type: 'pest', startDay: 40, endDay: 80 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'मक्का',
    tasks: {
      inspection: [
        { id: 'makka-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'makka-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 15, endDay: 50 },
        { id: 'makka-pest-check', title: 'कीट-रोग निगरानी', description: 'तना छेदक, फॉल आर्मीवर्म की जाँच करें।', type: 'pest', startDay: 30, endDay: 80 }
      ],
      water: [
        { id: 'makka-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 8, endDay: 20 },
        { id: 'makka-water-tassel', title: 'टेसलिंग/सिल्किंग में सिंचाई', description: 'फूल अवस्था (टेसलिंग/सिल्किंग) में पानी महत्वपूर्ण।', type: 'water', startDay: 50, endDay: 70 }
      ],
      fertilizer: [
        { id: 'makka-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय संतुलित खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'makka-fertilizer-veg', title: 'वृद्धि अवस्था में नाइट्रोजन', description: 'घुटने की ऊँचाई पर यूरिया दें।', type: 'fertilizer', startDay: 25, endDay: 40 },
        { id: 'makka-fertilizer-tassel', title: 'टेसलिंग से पहले खाद', description: 'टेसलिंग से पहले अंतिम खाद दें।', type: 'fertilizer', startDay: 45, endDay: 55 }
      ],
      weed: [
        { id: 'makka-weed-early', title: 'शुरुआती निराई-गुड़ाई', description: '15-20 दिन बाद पहली निराई-गुड़ाई।', type: 'weed', startDay: 15, endDay: 25 },
        { id: 'makka-weed-mid', title: 'दूसरी निराई-गुड़ाई', description: '30-35 दिन बाद दूसरी निराई-गुड़ाई।', type: 'weed', startDay: 30, endDay: 40 }
      ],
      pest: [
        { id: 'makka-fall-armyworm', title: 'फॉल आर्मीवर्म नियंत्रण', description: 'फॉल आर्मीवर्म के लक्षण पर तुरंत नियंत्रण।', type: 'pest', startDay: 20, endDay: 60 },
        { id: 'makka-stem-borer', title: 'तना छेदक नियंत्रण', description: 'तना छेदक कीट नियंत्रण।', type: 'pest', startDay: 30, endDay: 70 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'सोयाबीन',
    tasks: {
      inspection: [
        { id: 'soy-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'soy-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्रियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 15, endDay: 40 },
        { id: 'soy-pest-check', title: 'कीट-रोग निगरानी', description: 'गर्डल बीटल, सेमीलूपर, रस्ट रोग की जाँच।', type: 'pest', startDay: 30, endDay: 80 }
      ],
      water: [
        { id: 'soy-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 8, endDay: 20 },
        { id: 'soy-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने और फली बनने में नमी बनाए रखें।', type: 'water', startDay: 40, endDay: 70 }
      ],
      fertilizer: [
        { id: 'soy-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय DAP/RSS खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'soy-fertilizer-rhizobium', title: 'राइजोबियम/PSB कल्चर', description: 'बीज उपचार के लिए कल्चर उपयोग करें।', type: 'fertilizer', startDay: 0, endDay: 0 }
      ],
      weed: [
        { id: 'soy-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: '15-20 दिन बाद निराई-गुड़ाई/खरपतवारनाशी।', type: 'weed', startDay: 15, endDay: 25 },
        { id: 'soy-weed-mid', title: 'दूसरा खरपतवार नियंत्रण', description: '35-40 दिन बाद आवश्यक होने पर।', type: 'weed', startDay: 35, endDay: 45 }
      ],
      pest: [
        { id: 'soy-girdle-beetle', title: 'गर्डल बीटल नियंत्रण', description: 'गर्डल बीटल के लक्षण पर कीटनाशक छिड़कें।', type: 'pest', startDay: 35, endDay: 55 },
        { id: 'soy-rust', title: 'रस्ट रोग नियंत्रण', description: 'रस्ट रोग के लक्षण पर फफूंदनाशक छिड़कें।', type: 'pest', startDay: 50, endDay: 75 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'सरसों',
    tasks: {
      inspection: [
        { id: 'sarso-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'sarso-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 15, endDay: 50 },
        { id: 'sarso-pest-check', title: 'कीट-रोग निगरानी', description: 'माहू, पेंटेड बग, अल्टरनेरिया रोग की जाँच।', type: 'pest', startDay: 30, endDay: 100 }
      ],
      water: [
        { id: 'sarso-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 10, endDay: 25 },
        { id: 'sarso-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने और फली बनने में नमी बनाए रखें।', type: 'water', startDay: 50, endDay: 80 }
      ],
      fertilizer: [
        { id: 'sarso-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय N-P-K खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'sarso-fertilizer-veg', title: 'वृद्धि अवस्था में नाइट्रोजन', description: 'शाखा निकलने के समय यूरिया दें।', type: 'fertilizer', startDay: 25, endDay: 40 }
      ],
      weed: [
        { id: 'sarso-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: '15-20 दिन बाद निराई-गुड़ाई।', type: 'weed', startDay: 15, endDay: 25 }
      ],
      pest: [
        { id: 'sarso-aphid', title: 'माहू नियंत्रण', description: 'माहू कीट के लक्षण पर कीटनाशक छिड़कें।', type: 'pest', startDay: 30, endDay: 60 },
        { id: 'sarso-alternaria', title: 'अल्टरनेरिया रोग नियंत्रण', description: 'रोग के लक्षण पर फफूंदनाशक छिड़कें।', type: 'pest', startDay: 50, endDay: 90 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'लहसुन',
    tasks: {
      inspection: [
        { id: 'lahsun-check-germination', title: 'अंकुरण की जाँच', description: 'कली अंकुरण और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 15 },
        { id: 'lahsun-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों की वृद्धि और स्वास्थ्य देखें।', type: 'inspection', startDay: 30, endDay: 90 }
      ],
      water: [
        { id: 'lahsun-water-regular', title: 'नियमित सिंचाई', description: 'मिट्टी में नमी बनाए रखें, जलभराव न होने दें।', type: 'water', startDay: 15, endDay: 120 }
      ],
      fertilizer: [
        { id: 'lahsun-fertilizer-base', title: 'आधार खाद', description: 'रोपाई से पहले गोबर खाद + N-P-K डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'lahsun-fertilizer-veg', title: 'वृद्धि अवस्था में नाइट्रोजन', description: '30 और 60 दिन बाद यूरिया दें।', type: 'fertilizer', startDay: 30, endDay: 60 },
        { id: 'lahsun-fertilizer-bulb', title: 'बुल्ब निर्माण में पोटाश', description: 'बुल्ब बनने के समय पोटाश दें।', type: 'fertilizer', startDay: 70, endDay: 100 }
      ],
      weed: [
        { id: 'lahsun-weed-regular', title: 'नियमित निराई-गुड़ाई', description: 'समय-समय पर निराई-गुड़ाई करें।', type: 'weed', startDay: 20, endDay: 100 }
      ],
      pest: [
        { id: 'lahsun-thrips', title: 'थ्रिप्स नियंत्रण', description: 'थ्रिप्स कीट के लक्षण पर नियंत्रण करें।', type: 'pest', startDay: 30, endDay: 90 },
        { id: 'lahsun-purple-blotch', title: 'पर्पल ब्लॉच रोग नियंत्रण', description: 'रोग के लक्षण पर फफूंदनाशक छिड़कें।', type: 'pest', startDay: 40, endDay: 100 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'अरहर',
    tasks: {
      inspection: [
        { id: 'arhar-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 10 },
        { id: 'arhar-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 30, endDay: 90 },
        { id: 'arhar-pest-check', title: 'कीट-रोग निगरानी', description: 'फली छेदक, स्टेरिलिटी मोजेक रोग की जाँच।', type: 'pest', startDay: 60, endDay: 150 }
      ],
      water: [
        { id: 'arhar-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 12, endDay: 30 },
        { id: 'arhar-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने और फली बनने में सिंचाई करें।', type: 'water', startDay: 60, endDay: 120 }
      ],
      fertilizer: [
        { id: 'arhar-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय DAP/RSS खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 }
      ],
      weed: [
        { id: 'arhar-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: '20-25 दिन बाद निराई-गुड़ाई।', type: 'weed', startDay: 20, endDay: 30 },
        { id: 'arhar-weed-mid', title: 'दूसरा खरपतवार नियंत्रण', description: '50-60 दिन बाद आवश्यक होने पर।', type: 'weed', startDay: 50, endDay: 60 }
      ],
      pest: [
        { id: 'arhar-pod-borer', title: 'फली छेदक नियंत्रण', description: 'फली छेदक के लक्षण पर नियंत्रण करें।', type: 'pest', startDay: 70, endDay: 130 },
        { id: 'arhar-sterility', title: 'स्टेरिलिटी मोजेक रोग', description: 'रोग के लक्षण पर तुरंत उपचार करें।', type: 'pest', startDay: 60, endDay: 120 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'उड़द',
    tasks: {
      inspection: [
        { id: 'udad-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'udad-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 10, endDay: 35 },
        { id: 'udad-pest-check', title: 'कीट-रोग निगरानी', description: 'फली छेदक, YMV रोग की जाँच।', type: 'pest', startDay: 25, endDay: 65 }
      ],
      water: [
        { id: 'udad-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 8, endDay: 20 },
        { id: 'udad-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने और फली बनने में नमी बनाए रखें।', type: 'water', startDay: 30, endDay: 55 }
      ],
      fertilizer: [
        { id: 'udad-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय DAP/RSS खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'udad-fertilizer-rhizobium', title: 'राइजोबियम/PSB कल्चर', description: 'बीज उपचार के लिए कल्चर उपयोग करें।', type: 'fertilizer', startDay: 0, endDay: 0 }
      ],
      weed: [
        { id: 'udad-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: '15-20 दिन बाद निराई-गुड़ाई।', type: 'weed', startDay: 15, endDay: 25 }
      ],
      pest: [
        { id: 'udad-pod-borer', title: 'फली छेदक नियंत्रण', description: 'फली छेदक के लक्षण पर नियंत्रण करें।', type: 'pest', startDay: 30, endDay: 55 },
        { id: 'udad-ymv', title: 'YMV रोग नियंत्रण', description: 'YMV रोग के लक्षण पर उपचार करें।', type: 'pest', startDay: 25, endDay: 50 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'मूंग',
    tasks: {
      inspection: [
        { id: 'moong-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 7 },
        { id: 'moong-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 10, endDay: 30 },
        { id: 'moong-pest-check', title: 'कीट-रोग निगरानी', description: 'फली छेदक, YMV रोग की जाँच।', type: 'pest', startDay: 25, endDay: 55 }
      ],
      water: [
        { id: 'moong-water-early', title: 'शुरुआती सिंचाई', description: 'अंकुरण के बाद आवश्यकतानुसार सिंचाई।', type: 'water', startDay: 8, endDay: 20 },
        { id: 'moong-water-flowering', title: 'फूल अवस्था में सिंचाई', description: 'फूल आने और फली बनने में नमी बनाए रखें।', type: 'water', startDay: 25, endDay: 50 }
      ],
      fertilizer: [
        { id: 'moong-fertilizer-base', title: 'आधार खाद', description: 'बुवाई के समय DAP/RSS खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'moong-fertilizer-rhizobium', title: 'राइजोबियम/PSB कल्चर', description: 'बीज उपचार के लिए कल्चर उपयोग करें।', type: 'fertilizer', startDay: 0, endDay: 0 }
      ],
      weed: [
        { id: 'moong-weed-early', title: 'शुरुआती खरपतवार नियंत्रण', description: '15-20 दिन बाद निराई-गुड़ाई।', type: 'weed', startDay: 15, endDay: 25 }
      ],
      pest: [
        { id: 'moong-pod-borer', title: 'फली छेदक नियंत्रण', description: 'फली छेदक के लक्षण पर नियंत्रण करें।', type: 'pest', startDay: 30, endDay: 50 },
        { id: 'moong-ymv', title: 'YMV रोग नियंत्रण', description: 'YMV रोग के लक्षण पर उपचार करें।', type: 'pest', startDay: 25, endDay: 45 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'प्याज',
    tasks: {
      inspection: [
        { id: 'pyaaz-check-germination', title: 'अंकुरण/रोपाई की जाँच', description: 'नर्सरी अंकुरण या खेत में रोपाई की स्थिति देखें।', type: 'inspection', startDay: 0, endDay: 30 },
        { id: 'pyaaz-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों की वृद्धि और स्वास्थ्य देखें।', type: 'inspection', startDay: 45, endDay: 110 }
      ],
      water: [
        { id: 'pyaaz-water-regular', title: 'नियमित सिंचाई', description: 'मिट्टी में नमी बनाए रखें, जलभराव न होने दें।', type: 'water', startDay: 30, endDay: 120 }
      ],
      fertilizer: [
        { id: 'pyaaz-fertilizer-base', title: 'आधार खाद', description: 'रोपाई से पहले गोबर खाद + N-P-K डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'pyaaz-fertilizer-veg', title: 'वृद्धि अवस्था में नाइट्रोजन', description: '30, 60, 90 दिन बाद यूरिया दें।', type: 'fertilizer', startDay: 30, endDay: 90 },
        { id: 'pyaaz-fertilizer-bulb', title: 'बलब निर्माण में पोटाश', description: 'प्याज बनने के समय पोटाश दें।', type: 'fertilizer', startDay: 80, endDay: 110 }
      ],
      weed: [
        { id: 'pyaaz-weed-regular', title: 'नियमित निराई-गुड़ाई', description: 'समय-समय पर निराई-गुड़ाई करें।', type: 'weed', startDay: 30, endDay: 110 }
      ],
      pest: [
        { id: 'pyaaz-thrips', title: 'थ्रिप्स नियंत्रण', description: 'थ्रिप्स कीट के लक्षण पर नियंत्रण करें।', type: 'pest', startDay: 30, endDay: 110 },
        { id: 'pyaaz-purple-blotch', title: 'पर्पल ब्लॉच रोग नियंत्रण', description: 'रोग के लक्षण पर फफूंदनाशक छिड़कें।', type: 'pest', startDay: 40, endDay: 110 }
      ]
    },
    isActive: true
  },
  {
    cropName: 'सब्जियाँ',
    tasks: {
      inspection: [
        { id: 'sabji-check-germination', title: 'अंकुरण की जाँच', description: 'अंकुरण दर और पौधों की संख्या देखें।', type: 'inspection', startDay: 0, endDay: 10 },
        { id: 'sabji-inspection-veg', title: 'वनस्पतिक अवस्था निरीक्षण', description: 'पत्तियों और तने की वृद्धि देखें।', type: 'inspection', startDay: 15, endDay: 40 }
      ],
      water: [
        { id: 'sabji-water-regular', title: 'नियमित सिंचाई', description: 'मिट्टी में नमी बनाए रखें।', type: 'water', startDay: 10, endDay: 60 }
      ],
      fertilizer: [
        { id: 'sabji-fertilizer-base', title: 'आधार खाद', description: 'बुवाई/रोपाई से पहले संतुलित खाद डालें।', type: 'fertilizer', startDay: 0, endDay: 0 },
        { id: 'sabji-fertilizer-veg', title: 'वृद्धि अवस्था में खाद', description: 'आवश्यकतानुसार नाइट्रोजन दें।', type: 'fertilizer', startDay: 20, endDay: 50 }
      ],
      weed: [
        { id: 'sabji-weed-regular', title: 'नियमित खरपतवार नियंत्रण', description: 'समय-समय पर निराई-गुड़ाई करें।', type: 'weed', startDay: 15, endDay: 50 }
      ],
      pest: [
        { id: 'sabji-pest-general', title: 'सामान्य कीट-रोग निगरानी', description: 'कीट-रोग के लक्षण दिखने पर नियंत्रण करें।', type: 'pest', startDay: 20, endDay: 60 }
      ]
    },
    isActive: true
  }
];

/**
 * Safely seeds default CropConfig and TaskConfig documents when collections are empty.
 * Uses $setOnInsert so existing customized database records are never overwritten or deleted.
 */
export async function seedDefaultConfigsIfEmpty() {
  const [cropCount, taskCount] = await Promise.all([
    CropConfig.countDocuments(),
    TaskConfig.countDocuments(),
  ]);

  if (cropCount === 0) {
    for (const config of cropConfigs) {
      await CropConfig.updateOne(
        { cropName: config.cropName },
        { $setOnInsert: config },
        { upsert: true },
      );
    }
    console.log(`[Seed] Seeded ${cropConfigs.length} default CropConfig records`);
  }

  if (taskCount === 0) {
    for (const config of taskConfigs) {
      await TaskConfig.updateOne(
        { cropName: config.cropName },
        { $setOnInsert: config },
        { upsert: true },
      );
    }
    console.log(`[Seed] Seeded ${taskConfigs.length} default TaskConfig records`);
  }
}

async function seedConfigs() {
  dotenv.config();
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required to run seed-configs');
  }
  await mongoose.connect(process.env.MONGODB_URI);

  try {
    let upsertedCrops = 0;
    for (const config of cropConfigs) {
      const res = await CropConfig.updateOne(
        { cropName: config.cropName },
        { $setOnInsert: config },
        { upsert: true },
      );
      if (res.upsertedCount > 0) upsertedCrops += 1;
    }

    let upsertedTasks = 0;
    for (const config of taskConfigs) {
      const res = await TaskConfig.updateOne(
        { cropName: config.cropName },
        { $setOnInsert: config },
        { upsert: true },
      );
      if (res.upsertedCount > 0) upsertedTasks += 1;
    }

    console.log(`\n✅ Non-destructive seed complete (inserted ${upsertedCrops} crop configs, ${upsertedTasks} task configs; existing data preserved).`);
  } catch (error) {
    console.error('❌ Error seeding configs:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedConfigs();
}