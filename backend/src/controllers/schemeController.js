import Scheme from '../models/Scheme.js';

const DEFAULT_SCHEMES = [
  {
    slug: 'pm-kisan',
    icon: 'landmark',
    category: 'income',
    state: 'all',
    badge: 'प्रत्यक्ष लाभ',
    title: 'पीएम किसान सम्मान निधि (PM-KISAN)',
    description: 'पात्र किसान परिवारों को प्रति वर्ष ₹6,000 की आर्थिक सहायता तीन समान किश्तों (₹2,000 प्रत्येक) में सीधे बैंक खाते में मिलती है।',
    eligibility: 'सभी भूमिधारक किसान परिवार',
    link: 'https://pmkisan.gov.in/',
    sortOrder: 1,
  },
  {
    slug: 'pmfby',
    icon: 'shield',
    category: 'insurance',
    state: 'all',
    badge: 'फसल बीमा',
    title: 'प्रधानमंत्री फसल बीमा योजना (PMFBY)',
    description: 'प्राकृतिक आपदा, सूखा, ओलावृष्टि, कीट और रोग से फसल खराब होने पर किसानों को बीमा सुरक्षा और आर्थिक मुआवजा।',
    eligibility: 'ऋणी एवं गैर-ऋणी सभी किसान',
    link: 'https://pmfby.gov.in/',
    sortOrder: 2,
  },
  {
    slug: 'kcc',
    icon: 'credit-card',
    category: 'credit',
    state: 'all',
    badge: 'कृषि ऋण',
    title: 'किसान क्रेडिट कार्ड (KCC)',
    description: 'बीज, खाद, कीटनाशक और कृषि उपकरण खरीदने के लिए कम ब्याज दर (4% तक ब्याज अनुदान सहित) पर आसान फसल ऋण।',
    eligibility: 'कृषि, पशुपालन व मत्स्य किसान',
    link: 'https://www.myscheme.gov.in/',
    sortOrder: 3,
  },
  {
    slug: 'soil-health-card',
    icon: 'sprout',
    category: 'soil',
    state: 'all',
    badge: 'मृदा स्वास्थ्य',
    title: 'मृदा स्वास्थ्य कार्ड योजना (Soil Health Card)',
    description: 'खेत की मिट्टी की जांच के आधार पर पोषक तत्वों और संतुलित खाद की सटीक मात्रा की सिफारिश, जिससे लागत घटे और उपज बढ़े।',
    eligibility: 'देश के सभी किसान',
    link: 'https://soilhealth.dac.gov.in/',
    sortOrder: 4,
  },
  {
    slug: 'pmksy',
    icon: 'droplets',
    category: 'irrigation',
    state: 'all',
    badge: 'सूक्ष्म सिंचाई',
    title: 'प्रधानमंत्री कृषि सिंचाई योजना (PMKSY)',
    description: 'ड्रिप और स्प्रिंकलर सिंचाई प्रणाली लगाने पर केंद्र एवं राज्य सरकार द्वारा 45% से 55% तक अनुदान, जिससे पानी की बचत व उपज में वृद्धि हो।',
    eligibility: 'लघु, सीमांत व सभी भूमिधारक किसान',
    link: 'https://pmksy.gov.in/',
    sortOrder: 5,
  },
  {
    slug: 'enam',
    icon: 'store',
    category: 'market',
    state: 'all',
    badge: 'ई-मंडी',
    title: 'राष्ट्रीय कृषि बाजार (e-NAM)',
    description: 'ऑनलाइन पारदर्शी बोली के माध्यम से अपनी उपज देशभर की मंडियों में बेहतर मूल्य पर बेचने और सीधे बैंक खाते में भुगतान पाने की सुविधा।',
    eligibility: 'पंजीकृत किसान व मंडी विक्रेता',
    link: 'https://www.enam.gov.in/',
    sortOrder: 6,
  },
];

async function ensureSchemesSeeded() {
  const count = await Scheme.countDocuments();
  if (count > 0) return;
  try {
    await Scheme.insertMany(DEFAULT_SCHEMES, { ordered: false });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const getSchemes = async (req, res) => {
  try {
    await ensureSchemesSeeded();

    const { category, state, search } = req.query || {};
    const filter = { isActive: true };

    if (category && category !== 'all') {
      filter.category = String(category).trim();
    }

    if (state && state !== 'all') {
      filter.state = { $in: ['all', String(state).trim()] };
    }

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [
        { title: regex },
        { description: regex },
        { badge: regex },
        { eligibility: regex },
      ];
    }

    const schemes = await Scheme.find(filter).sort({ sortOrder: 1, createdAt: 1 }).lean();
    return res.json({ success: true, data: schemes });
  } catch (error) {
    console.error('[Schemes] Get error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createScheme = async (req, res) => {
  try {
    const {
      slug,
      badge,
      title,
      description,
      eligibility,
      category = 'other',
      state = 'all',
      icon = 'landmark',
      link,
      sortOrder = 100,
    } = req.body || {};

    const created = await Scheme.create({
      slug: String(slug).trim().toLowerCase(),
      badge: String(badge).trim(),
      title: String(title).trim(),
      description: String(description).trim(),
      eligibility: String(eligibility).trim(),
      category,
      state: String(state).trim() || 'all',
      icon: String(icon).trim() || 'landmark',
      link: String(link).trim(),
      sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 100,
    });

    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Scheme slug already exists' });
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('[Schemes] Create error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
