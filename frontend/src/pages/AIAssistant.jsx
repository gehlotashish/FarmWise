import {
  Bot,
  Send,
  User,
  Sprout,
  CloudSun,
  IndianRupee,
  Bug,
  Mic,
  MicOff,
  Volume2,
  Square,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import DOMPurify from "dompurify";
import { getUserData } from "../utils/userData";
import {
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  sendSahayakChat,
  sendSahayakVoice,
} from "../services/api";
import { getWeatherForecast } from "../services/weatherService";
import { getFarmingAdvice, getImportantAlert } from "../services/farmingAdviceService";
import { normalizeAIResponse, getFallbackMessage } from "../utils/aiResponse";
import {
  isSttSupported,
  isTtsSupported,
  startSpeechRecognition,
  speakText,
  stopSpeaking,
} from "../utils/speech";
import { PageHeader, StatusBadge, ErrorState } from "../components/ui";
import AiProviderSelector from "../components/AiProviderSelector";
import {
  formatAiProviderLabel,
  getSavedAiProvider,
  saveAiProvider,
} from "../utils/aiProvider";
import "./AIAssistant.css";

const sanitizeHtml = (html) =>
  DOMPurify.sanitize(html, {
    FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "input", "textarea", "select", "button"],
    FORBID_ATTR: ["onclick", "onerror", "onload", "onmouseover", "onfocus", "onblur", "style", "srcset"],
    ADD_ATTR: ["target", "rel"],
  });

const BR_PLACEHOLDER = "@@FW_BR@@";

const formatInlineMarkdown = (text) => {
  const withBrTokens = String(text || "").replace(/<br\s*\/?>/gi, BR_PLACEHOLDER);
  const escaped = withBrTokens
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replaceAll(BR_PLACEHOLDER, "<br />")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.*?)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  return sanitizeHtml(escaped);
};

const isTableSeparator = (line) =>
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$/.test(line);

const splitTableRow = (line) => {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
};

const renderMarkdown = (text) => {
  const safeText = (typeof text === "string" ? text : String(text || "")).replace(/\r\n/g, "\n");
  const lines = safeText.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="ai-md-hr" />);
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const cls = `ai-md-h${Math.min(level, 3)}`;
      const content = { __html: formatInlineMarkdown(headingMatch[2]) };
      if (level === 1) blocks.push(<h1 key={`h1-${i}`} className={cls} dangerouslySetInnerHTML={content} />);
      else if (level === 2) blocks.push(<h2 key={`h2-${i}`} className={cls} dangerouslySetInnerHTML={content} />);
      else blocks.push(<h3 key={`h3-${i}`} className={cls} dangerouslySetInnerHTML={content} />);
      i++;
      continue;
    }

    // Markdown pipe tables
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const startKey = i;
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|") && !isTableSeparator(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${startKey}`} className="ai-md-table-wrap">
          <table className="ai-md-table">
            <thead>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={`th-${hIdx}`} dangerouslySetInnerHTML={{ __html: formatInlineMarkdown(h) }} />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={`tr-${rIdx}`}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={`td-${rIdx}-${cIdx}`}
                      dangerouslySetInnerHTML={{ __html: formatInlineMarkdown(row[cIdx] || "") }}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines = [];
      const startKey = i;
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${startKey}`}
          className="ai-md-quote"
          dangerouslySetInnerHTML={{ __html: formatInlineMarkdown(quoteLines.join(" ")) }}
        />
      );
      continue;
    }

    const isOrderedStart = /^\s*\d+[.)]\s+/.test(line);
    const isUnorderedStart = /^\s*[-*•]\s+/.test(line);
    if (isOrderedStart || isUnorderedStart) {
      const startKey = i;
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = isOrderedStart
          ? cur.match(/^\s*\d+[.)]\s+(.+)$/)
          : cur.match(/^\s*[-*•]\s+(.+)$/);
        if (!m) break;
        items.push(
          <li
            key={`li-${i}`}
            dangerouslySetInnerHTML={{ __html: formatInlineMarkdown(m[1]) }}
          />
        );
        i++;
      }
      blocks.push(
        isOrderedStart ? (
          <ol key={`ol-${startKey}`} className="ai-md-list">{items}</ol>
        ) : (
          <ul key={`ul-${startKey}`} className="ai-md-list">{items}</ul>
        )
      );
      continue;
    }

    if (trimmed) {
      blocks.push(
        <p
          key={`p-${i}`}
          className="ai-md-p"
          dangerouslySetInnerHTML={{ __html: formatInlineMarkdown(line) }}
        />
      );
    }
    i++;
  }

  return blocks;
};

const calculateCropAge = (sowingDateString) => {
  if (!sowingDateString) return null;
  const [year, month, day] = String(sowingDateString).slice(0, 10).split("-").map(Number);
  const sowingDate = new Date(year, month - 1, day);
  if (!year || !month || !day || Number.isNaN(sowingDate.getTime())) return null;
  const today = new Date();
  sowingDate.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - sowingDate.getTime()) / 86400000);
};

function AIAssistant() {
  const location = useLocation();
  const farmerId = getCurrentFarmerId();
  const userData = getUserData();
  const rawName = userData?.profile?.name ?? "";
  const greetName = rawName ? `${rawName.trim()} जी` : "किसान जी";
  const storageKey = `farmwise_ai_history_${farmerId || "guest"}`;

  const welcomeMessage = useMemo(
    () => ({
      role: "ai",
      text: `${greetName}! 👋 मैं FarmWise AI हूँ। आप मुझसे फसल, मौसम, सिंचाई, रोग-कीट, मंडी भाव और खेती की लागत से जुड़े सवाल पूछ सकते हैं।`,
    }),
    [greetName]
  );

  const [messages, setMessages] = useState(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [welcomeMessage];
  });

  const [input, setInput] = useState(() => location.state?.initialPrompt || "");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState("hi-IN");
  const [aiProvider, setAiProvider] = useState(() => getSavedAiProvider());
  const [autoSpeakVoiceReplies, setAutoSpeakVoiceReplies] = useState(true);
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const [activeCrops, setActiveCrops] = useState([]);
  const [fields, setFields] = useState([]);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);

  const sttSupported = isSttSupported();
  const ttsSupported = isTtsSupported();

  useEffect(() => () => {
    recognitionRef.current?.abort();
    stopSpeaking();
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage quota errors
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, storageKey]);

  useEffect(() => {
    if (!farmerId) return;
    let active = true;
    Promise.all([
      getCropsByFarmerId(farmerId).catch(() => ({ data: [] })),
      getFieldsByFarmerId(farmerId).catch(() => ({ data: [] })),
    ]).then(([cropsRes, fieldsRes]) => {
      if (!active) return;
      const allCrops = cropsRes?.data || [];
      setActiveCrops(allCrops.filter((c) => c.status === "active"));
      setFields(fieldsRes?.data || []);
    });
    return () => {
      active = false;
    };
  }, [farmerId]);

  const primaryCrop = activeCrops[0] || null;
  const primaryField = useMemo(() => {
    if (primaryCrop) {
      const match = fields.find((f) => String(f._id) === String(primaryCrop.fieldId));
      if (match) return match;
    }
    return fields[0] || null;
  }, [primaryCrop, fields]);

  const locationName =
    primaryField?.location?.trim() ||
    [userData?.profile?.district, userData?.profile?.state].filter(Boolean).join(", ") ||
    userData?.profile?.location?.trim() ||
    "इंदौर, मध्य प्रदेश";

  const isWeatherQuestion = (text) =>
    /मौसम|weather|forecast|बारिश|तूफान/.test(text.toLowerCase());

  const isFarmingAdviceQuestion = (text) =>
    /क्या करना|सलाह|सिंचाई|खाद|उर्वरक|कीट|रोग/.test(text.toLowerCase());

  const playResponseAudio = (msgText, index, spokenOverride = "") => {
    if (!ttsSupported) {
      setChatError("आपके ब्राउज़र में टेक्स्ट-टू-स्पीच समर्थित नहीं है।");
      return;
    }

    if (speakingIndex === index) {
      stopSpeaking();
      setSpeakingIndex(null);
      return;
    }

    speakText(spokenOverride || msgText, {
      lang: voiceLanguage,
      onStart: () => setSpeakingIndex(index),
      onEnd: () => setSpeakingIndex((curr) => (curr === index ? null : curr)),
      onError: (msg) => {
        setSpeakingIndex(null);
        if (msg) setChatError(msg);
      },
    });
  };

  const handleStopAudio = () => {
    stopSpeaking();
    setSpeakingIndex(null);
  };

  const buildConversationHistory = () => (
    messages
      .slice(-8)
      .map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.text,
      }))
  );

  const callAIChat = async (text, { fromVoice = false } = {}) => {
    try {
      const historyPayload = buildConversationHistory();
      const data = fromVoice
        ? await sendSahayakVoice({
            transcript: text,
            history: historyPayload,
            language: voiceLanguage,
            provider: aiProvider,
          })
        : await sendSahayakChat({
            message: text,
            history: historyPayload,
            language: voiceLanguage,
            provider: aiProvider,
          });

      if (data?.success) {
        const normalized = normalizeAIResponse(data.response);
        const reply = normalized?.trim() ? normalized : getFallbackMessage();
        const spokenText = data.spokenText || reply;
        const providerBadge = formatAiProviderLabel(data.providerUsed, data.fallbackUsed);
        let insertedIndex = -1;
        setMessages((prev) => {
          const next = [...prev, { role: "ai", text: reply, spokenText, providerBadge }];
          insertedIndex = next.length - 1;
          return next;
        });

        if (fromVoice && autoSpeakVoiceReplies && ttsSupported && spokenText) {
          requestAnimationFrame(() => {
            playResponseAudio(reply, insertedIndex >= 0 ? insertedIndex : messages.length + 1, spokenText);
          });
        }
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "ai", text: data?.message || getFallbackMessage() },
        ]);
      }
    } catch (err) {
      setChatError(err.message || "AI सेवा से संपर्क नहीं हो सका।");
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: `माफ़ करें, "${text}" का जवाब अभी प्राप्त नहीं हो पाया। कृपया थोड़ी देर बाद पुनः प्रयास करें।`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (customText, options = {}) => {
    const { fromVoice = false } = options;
    const text = (typeof customText === "string" ? customText : input).trim();
    if (!text || sending) return;

    handleStopAudio();
    setChatError("");
    setMessages((prev) => [...prev, { role: "user", text, inputMode: fromVoice ? "voice" : "text" }]);
    if (typeof customText !== "string") setInput("");
    setSending(true);

    if (isWeatherQuestion(text)) {
      try {
        const forecast = await getWeatherForecast(locationName, 5);
        if (forecast?.days?.length) {
          const lines = forecast.days.map(
            (d) => `${d.dateHi}: ${d.condition}, तापमान ${d.tempMin}–${d.tempMax}°C, बारिश ${d.rainChance}%`
          );
          const replyText = `${forecast.location || locationName} में अगले ${forecast.count} दिनों का मौसम:\n${lines.join("\n")}`;
          setMessages((prev) => [...prev, { role: "ai", text: replyText }]);
          if (fromVoice && autoSpeakVoiceReplies && ttsSupported) {
            playResponseAudio(replyText, messages.length + 1);
          }
          setSending(false);
          return;
        }
      } catch {
        // fallback to AI chat
      }
    }

    if (isFarmingAdviceQuestion(text) && primaryCrop?.crop && primaryCrop?.sowingDate) {
      try {
        const forecast = await getWeatherForecast(locationName, 1);
        const todayWeather = forecast?.days?.[0];
        const cropAge = calculateCropAge(primaryCrop.sowingDate);
        if (todayWeather && cropAge !== null && cropAge >= 0) {
          const [advice, alert] = await Promise.all([
            getFarmingAdvice(primaryCrop.crop, cropAge, todayWeather.tempMax, todayWeather.rainChance, todayWeather.windSpeed, 60),
            getImportantAlert(primaryCrop.crop, cropAge, todayWeather.tempMax, todayWeather.rainChance, todayWeather.windSpeed, 60),
          ]);
          let reply = "";
          if (advice?.message) reply += `${advice.messageTitle || "कृषि सलाह"}: ${advice.message}\n`;
          if (alert?.message) reply += `\n${alert.title || "चेतावनी"}: ${alert.message}`;
          if (reply.trim()) {
            const replyText = reply.trim();
            setMessages((prev) => [...prev, { role: "ai", text: replyText }]);
            if (fromVoice && autoSpeakVoiceReplies && ttsSupported) {
              playResponseAudio(replyText, messages.length + 1);
            }
            setSending(false);
            return;
          }
        }
      } catch {
        // fallback to AI chat
      }
    }

    await callAIChat(text, { fromVoice });
  };

  const handleVoiceInput = () => {
    if (!sttSupported) {
      setChatError("आपके ब्राउज़र में वॉइस इनपुट समर्थित नहीं है। कृपया टाइप करके पूछें।");
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    handleStopAudio();
    setChatError("");
    setListening(true);

    recognitionRef.current = startSpeechRecognition({
      lang: voiceLanguage,
      interimResults: true,
      onInterim: (interimText) => {
        setInput(interimText);
      },
      onResult: (finalText) => {
        setListening(false);
        setInput("");
        handleSend(finalText, { fromVoice: true });
      },
      onError: (msg) => {
        setListening(false);
        setChatError(msg);
      },
      onEnd: () => {
        setListening(false);
      },
    });
  };

  const handleResetChat = () => {
    handleStopAudio();
    recognitionRef.current?.abort();
    setListening(false);
    setMessages([welcomeMessage]);
    setChatError("");
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const suggestions = [
    {
      icon: Sprout,
      text: primaryCrop
        ? `${primaryCrop.crop} की फसल में अभी क्या करना चाहिए?`
        : "गेहूँ की फसल में अभी क्या करना चाहिए?",
    },
    { icon: CloudSun, text: "अगले कुछ दिनों का मौसम कैसा रहेगा?" },
    { icon: IndianRupee, text: "बेहतर मंडी भाव पाने के लिए उपज कब और कैसे बेचें?" },
    { icon: Bug, text: "फसल में कीट और फफूंदी रोग के शुरुआती लक्षण व बचाव क्या हैं?" },
  ];

  return (
    <section className="fw-page ai-page-v2">
      <PageHeader
        eyebrow="स्मार्ट कृषि सलाहकार"
        title="AI सहायक"
        subtitle="फसल रोग, सिंचाई, खाद, मौसम और लाभ से जुड़े सवाल तुरंत पूछें।"
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <StatusBadge variant="success">ऑनलाइन</StatusBadge>
            <button type="button" className="fw-btn fw-btn-outline" onClick={handleResetChat}>
              <RotateCcw size={15} />
              नई चैट
            </button>
          </div>
        }
      />

      {chatError && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <ErrorState inline message={chatError} />
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="fw-btn fw-btn-outline"
              onClick={() => {
                const next = aiProvider === "nvidia" ? "gemini" : "nvidia";
                saveAiProvider(next);
                setAiProvider(next);
                setChatError("");
              }}
            >
              {aiProvider === "nvidia" ? "Krishi Pro पर बदलें" : "Krishi Smart पर बदलें"}
            </button>
          </div>
        </div>
      )}

      <div className="fw-card ai-shell">
        <div className="ai-shell-top">
          <div className="ai-shell-brand">
            <div className="ai-bot-badge">
              <Bot size={22} />
            </div>
            <div>
              <strong>FarmWise AI सलाहकार (टेक्स्ट + वॉइस)</strong>
              <span>
                {primaryCrop
                  ? `सक्रिय संदर्भ: ${primaryCrop.crop} (${locationName})`
                  : `क्षेत्र: ${locationName}`}
              </span>
            </div>
          </div>

          <div className="ai-voice-toolbar">
            <AiProviderSelector value={aiProvider} onChange={setAiProvider} />

            <div className="ai-lang-switch" role="group" aria-label="आवाज़ और जवाब की भाषा">
              <button
                type="button"
                className={voiceLanguage === "hi-IN" ? "active" : ""}
                onClick={() => setVoiceLanguage("hi-IN")}
              >
                हिन्दी
              </button>
              <button
                type="button"
                className={voiceLanguage === "en-IN" ? "active" : ""}
                onClick={() => setVoiceLanguage("en-IN")}
              >
                English
              </button>
            </div>

            {ttsSupported && (
              <label className="ai-autospeak-toggle">
                <input
                  type="checkbox"
                  checked={autoSpeakVoiceReplies}
                  onChange={(e) => setAutoSpeakVoiceReplies(e.target.checked)}
                />
                <span>वॉइस पर बोलकर सुनाएं</span>
              </label>
            )}

            {speakingIndex !== null && (
              <button type="button" className="ai-stop-audio-pill" onClick={handleStopAudio}>
                <Square size={12} /> ऑडियो रोकें
              </button>
            )}
          </div>
        </div>

        <div className="ai-messages-v2">
          {messages.map((msg, index) => (
            <div key={index} className={`ai-msg-row ${msg.role === "user" ? "user" : "bot"}`}>
              <div className={`ai-msg-avatar ${msg.role === "user" ? "user" : "bot"}`}>
                {msg.role === "user" ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div className={`ai-msg-bubble ${msg.role === "user" ? "user" : "bot"}`}>
                {msg.role === "ai" ? (
                  <>
                    {renderMarkdown(msg.text)}
                    {(ttsSupported || msg.providerBadge) && (
                      <div className="ai-msg-audio-bar" style={{ justifyContent: "space-between", alignItems: "center" }}>
                        {msg.providerBadge ? (
                          <span style={{ fontSize: "11px", color: "#5c7062", fontWeight: 600 }}>
                            {msg.providerBadge}
                          </span>
                        ) : <span />}
                        {ttsSupported && (
                          <button
                            type="button"
                            className={`ai-tts-btn ${speakingIndex === index ? "is-stop" : ""}`}
                            onClick={() => playResponseAudio(msg.text, index, msg.spokenText)}
                          >
                            {speakingIndex === index ? (
                              <>
                                <Square size={12} /> रोकें
                              </>
                            ) : (
                              <>
                                <Volume2 size={13} /> सुनें
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p>{msg.text}</p>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="ai-msg-row bot">
              <div className="ai-msg-avatar bot">
                <Bot size={16} />
              </div>
              <div className="ai-msg-bubble bot">
                <p>जवाब तैयार हो रहा है...</p>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="ai-suggestions-v2">
          <span className="ai-sug-label">सुझाए गए प्रश्न:</span>
          <div className="ai-sug-grid">
            {suggestions.map(({ icon: Icon, text }, idx) => (
              <button
                key={idx}
                type="button"
                className="ai-sug-chip"
                onClick={() => handleSend(text)}
                disabled={sending}
              >
                <Icon size={15} />
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>

        {listening && (
          <div className="ai-listening-banner" role="status">
            <span className="ai-listening-dot" />
            <span>
              सुन रहे हैं ({voiceLanguage === "hi-IN" ? "हिन्दी / Hinglish" : "English"})... अपना सवाल बोलें
            </span>
          </div>
        )}

        <form
          className="ai-input-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <button
            type="button"
            className={`fw-icon-btn ${listening ? "listening" : ""}`}
            onClick={handleVoiceInput}
            aria-label={listening ? "सुनना बंद करें" : "बोलकर पूछें"}
            title={sttSupported ? (listening ? "सुनना बंद करें" : "बोलकर पूछें") : "ब्राउज़र में वॉइस इनपुट समर्थित नहीं"}
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <input
            type="text"
            placeholder={listening ? "आपकी आवाज़ सुनी जा रही है..." : "अपना खेती से जुड़ा सवाल लिखें या माइक से बोलें..."}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            className="fw-btn fw-btn-primary"
            disabled={sending || !input.trim()}
            aria-label="संदेश भेजें"
          >
            <Send size={16} />
            भेजें
          </button>
        </form>
      </div>
    </section>
  );
}

export default AIAssistant;
