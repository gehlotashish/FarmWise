import {
  Search,
  Sprout,
  CloudSun,
  Store,
  WalletCards,
  Bot,
  MapPin,
  ChevronDown,
  MessageCircle,
  Phone,
  BookOpen,
} from "lucide-react";
import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";

import "./Help.css";

const CATEGORIES = [
  {
    icon: Sprout,
    title: "फसल प्रबंधन",
    text: "फसल जोड़ना, प्रगति और फसल की जानकारी",
    route: "/crops",
  },
  {
    icon: CloudSun,
    title: "मौसम",
    text: "मौसम और खेती से जुड़े अलर्ट",
    route: "/",
  },
  {
    icon: Store,
    title: "मंडी भाव",
    text: "मंडी और फसल के वर्तमान भाव",
    route: "/mandi",
  },
  {
    icon: WalletCards,
    title: "लाभ योजना",
    text: "लागत, आमदनी और अनुमानित लाभ",
    route: "/profit",
  },
  {
    icon: Bot,
    title: "AI सहायक",
    text: "खेती से जुड़े सवाल और सलाह",
    route: "/ai",
  },
  {
    icon: MapPin,
    title: "मेरे खेत",
    text: "खेत और क्षेत्रफल की जानकारी",
    route: "/fields",
  },
];

const FAQS = [
  {
    question: "FarmWise में नई फसल कैसे जोड़ें?",
    answer:
      "मेरी फसल पेज पर जाकर 'फसल जोड़ें' बटन पर क्लिक करें, अपना खेत, क्षेत्रफल और बुवाई की तारीख भरकर सेव करें।",
  },
  {
    question: "मंडी भाव कितनी बार अपडेट होते हैं?",
    answer:
      "मंडी भाव सरकारी AGMARKNET स्रोत से अपडेट होते हैं। फसल बेचने से पहले स्थानीय मंडी में वर्तमान भाव की पुष्टि अवश्य करें।",
  },
  {
    question: "AI सहायक किन सवालों का जवाब दे सकता है?",
    answer:
      "AI सहायक फसल, सिंचाई, मौसम, रोग-कीट, मंडी भाव और खेती की लागत जैसे विषयों पर तुरंत मार्गदर्शन दे सकता है।",
  },
  {
    question: "क्या FarmWise की सलाह पर सीधे खेती का निर्णय लेना चाहिए?",
    answer:
      "FarmWise की सलाह सामान्य मार्गदर्शन के लिए है। महत्वपूर्ण निर्णय से पहले स्थानीय कृषि विशेषज्ञ की सलाह लेना बेहतर है।",
  },
];

function Help() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [showContactInfo, setShowContactInfo] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) return CATEGORIES;
    return CATEGORIES.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.text.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const filteredFaqs = useMemo(() => {
    if (!normalizedQuery) return FAQS;
    return FAQS.filter(
      (faq) =>
        faq.question.toLowerCase().includes(normalizedQuery) ||
        faq.answer.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  return (
    <section className="help-page">
      {/* HEADER */}
      <div className="help-header">
        <div>
          <h1>सहायता केंद्र</h1>
          <p>
            FarmWise इस्तेमाल करने में कोई परेशानी हो तो यहाँ तुरंत मदद पाएं।
          </p>
        </div>
      </div>

      {/* SEARCH */}
      <div className="help-search-card">
        <div className="help-search">
          <Search size={20} />
          <input
            type="text"
            placeholder="आप किस चीज़ में मदद चाहते हैं?"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="सहायता खोजें"
          />
        </div>

        <span>
          उदाहरण: फसल कैसे जोड़ें, मंडी भाव, AI सहायक...
        </span>
      </div>

      {/* CATEGORIES */}
      <div className="help-section-title">
        <div>
          <h2>आपको किस बारे में मदद चाहिए?</h2>
          <span>संबंधित अनुभाग पर जाने के लिए क्लिक करें</span>
        </div>
      </div>

      <div className="help-categories">
        {filteredCategories.map((item) => {
          const Icon = item.icon;

          return (
            <button
              type="button"
              className="help-category"
              key={item.title}
              onClick={() => navigate(item.route)}
            >
              <div className="help-category-icon">
                <Icon size={21} />
              </div>

              <div>
                <strong>{item.title}</strong>
                <span>{item.text}</span>
              </div>

              <ChevronDown className="help-category-arrow" size={17} />
            </button>
          );
        })}
      </div>

      {/* FAQ */}
      <div className="faq-section">
        <div className="help-section-title">
          <div>
            <h2>अक्सर पूछे जाने वाले सवाल</h2>
            <span>सामान्य प्रश्न और उत्तर</span>
          </div>
        </div>

        <div className="faq-list">
          {filteredFaqs.length > 0 ? (
            filteredFaqs.map((faq) => (
              <details className="faq-item" key={faq.question}>
                <summary>
                  <span>{faq.question}</span>
                  <ChevronDown size={18} />
                </summary>

                <p>{faq.answer}</p>
              </details>
            ))
          ) : (
            <p className="help-empty-text">
              &quot;{searchQuery}&quot; से संबंधित कोई प्रश्न नहीं मिला।
            </p>
          )}
        </div>
      </div>

      {/* SUPPORT */}
      <div className="support-card">
        <div className="support-main">
          <div className="support-icon">
            <MessageCircle size={23} />
          </div>

          <div>
            <h3>फिर भी मदद चाहिए?</h3>
            <p>
              हमारी सहायता टीम से संपर्क करें या AI सहायक से तुरंत सवाल पूछें।
            </p>
            {showContactInfo && (
              <p className="support-contact-detail">
                किसान हेल्पलाइन: 1800-180-1551 (सुबह 6 बजे – रात 10 बजे) • ईमेल: support@farmwise.in
              </p>
            )}
          </div>
        </div>

        <div className="support-actions">
          <button type="button" onClick={() => navigate("/ai")}>
            <MessageCircle size={17} />
            AI चैट सहायता
          </button>

          <button
            type="button"
            onClick={() => setShowContactInfo((prev) => !prev)}
          >
            <Phone size={17} />
            संपर्क करें
          </button>

          <button type="button" onClick={() => navigate("/schemes")}>
            <BookOpen size={17} />
            सरकारी योजनाएँ
          </button>
        </div>
      </div>

      <p className="help-version">
        FarmWise • सहायता केंद्र • संस्करण 1.0
      </p>
    </section>
  );
}

export default Help;
