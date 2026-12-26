import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Mic,
  MicOff,
  Volume2,
  Square,
  Send,
  X,
  Bot,
  Sparkles,
  ExternalLink,
  Loader2,
  Stethoscope,
} from "lucide-react";
import { sendSahayakVoice } from "../services/api";
import {
  isSttSupported,
  isTtsSupported,
  startSpeechRecognition,
  speakText,
  stopSpeaking,
} from "../utils/speech";
import AiProviderSelector from "./AiProviderSelector";
import {
  formatAiProviderLabel,
  getSavedAiProvider,
  saveAiProvider,
} from "../utils/aiProvider";
import "./GlobalVoiceAssistant.css";

const VOICE_COMMAND_SUGGESTIONS = [
  "आज मुझे खेत में क्या करना चाहिए?",
  "मेरी फसलों का पूरा विवरण बताएं",
  "मेरे पास कुल कितनी ज़मीन है?",
  "मेरी फसल अभी किस अवस्था में है?",
  "मेरा अनुमानित खेती खर्च कितना है?",
  "मेरी अगली सिंचाई कब है?",
  "मुझे अनुमानित लाभ कितना हो रहा है?",
];

export default function GlobalVoiceAssistant() {
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState("hi-IN");
  const [aiProvider, setAiProvider] = useState(() => getSavedAiProvider());
  const [providerBadge, setProviderBadge] = useState("");
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [reply, setReply] = useState("");
  const [spokenReply, setSpokenReply] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);

  const recognitionRef = useRef(null);
  const mountedRef = useRef(true);

  const sttSupported = isSttSupported();
  const ttsSupported = isTtsSupported();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      recognitionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  // Stop active listening or playback when closing panel
  const handleClose = () => {
    recognitionRef.current?.stop();
    setListening(false);
    stopSpeaking();
    setSpeaking(false);
    setIsOpen(false);
  };

  const handlePlayReply = (textToRead, spokenOverride = "") => {
    const content = spokenOverride || textToRead;
    if (!content || !ttsSupported) return;

    speakText(content, {
      lang: language,
      onStart: () => {
        if (mountedRef.current) setSpeaking(true);
      },
      onEnd: () => {
        if (mountedRef.current) setSpeaking(false);
      },
      onError: (msg) => {
        if (mountedRef.current) {
          setSpeaking(false);
          setError(msg);
        }
      },
    });
  };

  const handleStopAudio = () => {
    stopSpeaking();
    setSpeaking(false);
  };

  const submitVoiceQuery = async (queryText, { autoSpeak = true } = {}) => {
    const clean = (queryText || "").trim();
    if (!clean || loading) return;

    setError("");
    setTranscript(clean);
    setManualInput("");
    setLoading(true);
    handleStopAudio();

    try {
      const data = await sendSahayakVoice({
        transcript: clean,
        history,
        language,
        provider: aiProvider,
      });

      if (!mountedRef.current) return;

      const aiReply = data?.response || "";
      const aiSpoken = data?.spokenText || aiReply;

      setReply(aiReply);
      setSpokenReply(aiSpoken);
      setProviderBadge(formatAiProviderLabel(data?.providerUsed, data?.fallbackUsed));
      setHistory((prev) => [
        ...prev.slice(-6),
        { role: "user", content: clean },
        { role: "assistant", content: aiReply },
      ]);

      if (autoSpeak && ttsSupported && aiSpoken) {
        handlePlayReply(aiReply, aiSpoken);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message || "एआई सहायक से संपर्क करने में समस्या आई।");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const handleToggleMic = () => {
    if (!sttSupported) {
      setError("आपके ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। नीचे टाइप करके पूछें।");
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    handleStopAudio();
    setError("");
    setListening(true);

    recognitionRef.current = startSpeechRecognition({
      lang: language,
      interimResults: true,
      onInterim: (interimText) => {
        if (mountedRef.current) setTranscript(interimText);
      },
      onResult: (finalText) => {
        if (!mountedRef.current) return;
        setListening(false);
        submitVoiceQuery(finalText, { autoSpeak: true });
      },
      onError: (msg) => {
        if (!mountedRef.current) return;
        setListening(false);
        setError(msg);
      },
      onEnd: () => {
        if (mountedRef.current) setListening(false);
      },
    });
  };

  const handleOpenSahayak = () => {
    handleClose();
    if (location.pathname !== "/ai") {
      navigate("/ai");
    }
  };

  const handleOpenCropDoctor = () => {
    handleClose();
    if (location.pathname !== "/crop-doctor") {
      navigate("/crop-doctor");
    }
  };

  return (
    <div className="fw-floating-voice-root" aria-live="polite">
      {isOpen && (
        <section
          className="fw-voice-popup"
          aria-label="FarmWise ग्लोबल वॉइस सहायक"
        >
          <header className="fw-voice-popup-header">
            <div className="fw-voice-brand">
              <div className="fw-voice-brand-icon">
                <Bot size={18} />
              </div>
              <div>
                <h3>FarmWise वॉइस सहायक</h3>
                <span>आपके खेत व फसल डेटा पर आधारित</span>
              </div>
            </div>

            <div className="fw-voice-header-actions">
              <div className="fw-voice-lang-toggle" role="group" aria-label="भाषा चुनें">
                <button
                  type="button"
                  className={language === "hi-IN" ? "active" : ""}
                  onClick={() => setLanguage("hi-IN")}
                >
                  हिन्दी
                </button>
                <button
                  type="button"
                  className={language === "en-IN" ? "active" : ""}
                  onClick={() => setLanguage("en-IN")}
                >
                  EN
                </button>
              </div>
              <button
                type="button"
                className="fw-voice-close-btn"
                onClick={handleClose}
                aria-label="सहायक बंद करें"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="fw-voice-popup-body">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <AiProviderSelector value={aiProvider} onChange={setAiProvider} />
            </div>

            {/* Mic & listening visual control */}
            <div className="fw-voice-mic-panel">
              <button
                type="button"
                className={`fw-voice-mic-circle ${listening ? "is-listening" : ""}`}
                onClick={handleToggleMic}
                disabled={loading}
                aria-label={listening ? "सुनना बंद करें" : "बोलकर पूछें"}
              >
                {listening ? <MicOff size={24} /> : <Mic size={24} />}
              </button>
              <div className="fw-voice-mic-status">
                <strong>
                  {listening
                    ? "सुन रहे हैं... स्पष्ट बोलें"
                    : loading
                    ? "आपकी फसल व खेत डेटा जांच रहे हैं..."
                    : sttSupported
                    ? "बोलने के लिए माइक दबाएं"
                    : "वॉइस टाइपिंग उपलब्ध नहीं — नीचे लिखें"}
                </strong>
                <span>
                  {listening
                    ? "प्रश्न पूरा होने पर स्वतः जवाब मिलेगा"
                    : "हिंदी, Hinglish या English में पूछें"}
                </span>
              </div>
            </div>

            {/* Transcript box */}
            {transcript && (
              <div className="fw-voice-box fw-voice-transcript">
                <span className="fw-voice-box-label">आपका प्रश्न:</span>
                <p>{transcript}</p>
              </div>
            )}

            {/* Error alert */}
            {error && (
              <div className="fw-voice-error" role="alert" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span>{error}</span>
                <button
                  type="button"
                  className="fw-voice-audio-btn"
                  style={{ alignSelf: "flex-start" }}
                  onClick={() => {
                    const next = aiProvider === "nvidia" ? "gemini" : "nvidia";
                    saveAiProvider(next);
                    setAiProvider(next);
                    setError("");
                  }}
                >
                  {aiProvider === "nvidia" ? "Krishi Pro पर बदलें" : "Krishi Smart पर बदलें"}
                </button>
              </div>
            )}

            {/* Loading indicator */}
            {loading && (
              <div className="fw-voice-loading">
                <Loader2 size={16} className="fw-spin" />
                <span>AI उत्तर तैयार कर रहा है...</span>
              </div>
            )}

            {/* AI Response box */}
            {reply && !loading && (
              <div className="fw-voice-box fw-voice-response">
                <div className="fw-voice-response-head">
                  <span className="fw-voice-box-label">
                    <Sparkles size={13} /> {providerBadge ? `AI सलाह (${providerBadge})` : "AI सलाह"}
                  </span>
                  {ttsSupported && (
                    <div className="fw-voice-audio-controls">
                      {!speaking ? (
                        <button
                          type="button"
                          className="fw-voice-audio-btn"
                          onClick={() => handlePlayReply(reply, spokenReply)}
                        >
                          <Volume2 size={14} /> सुनें
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="fw-voice-audio-btn is-stop"
                          onClick={handleStopAudio}
                        >
                          <Square size={12} /> रोकें
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <p className="fw-voice-reply-text">{reply}</p>
              </div>
            )}

            {/* Quick Voice Command Suggestions */}
            {!reply && !loading && (
              <div className="fw-voice-suggestions">
                <span className="fw-voice-suggestions-title">त्वरित प्रश्न चुनें:</span>
                <div className="fw-voice-chip-list">
                  {VOICE_COMMAND_SUGGESTIONS.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      className="fw-voice-chip"
                      onClick={() => submitVoiceQuery(cmd, { autoSpeak: true })}
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className="fw-voice-popup-footer">
            <form
              className="fw-voice-text-form"
              onSubmit={(e) => {
                e.preventDefault();
                submitVoiceQuery(manualInput, { autoSpeak: false });
              }}
            >
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="या यहाँ प्रश्न लिखें..."
                disabled={loading}
              />
              <button
                type="submit"
                disabled={!manualInput.trim() || loading}
                aria-label="भेजें"
              >
                <Send size={15} />
              </button>
            </form>

            <div className="fw-voice-nav-links">
              <button
                type="button"
                className="fw-voice-link-btn"
                onClick={handleOpenSahayak}
              >
                <ExternalLink size={14} /> AI सहायक खोलें
              </button>
              <button
                type="button"
                className="fw-voice-link-btn"
                onClick={handleOpenCropDoctor}
              >
                <Stethoscope size={14} /> AI फसल डॉक्टर
              </button>
            </div>
          </footer>
        </section>
      )}

      <button
        type="button"
        className={`fw-voice-fab ${isOpen ? "is-open" : ""} ${listening ? "is-listening" : ""}`}
        onClick={() => (isOpen ? handleClose() : setIsOpen(true))}
        aria-label={isOpen ? "AI वॉइस सहायक बंद करें" : "AI वॉइस सहायक खोलें"}
        title="FarmWise AI वॉइस सहायक"
      >
        {isOpen ? <X size={24} /> : <Mic size={24} />}
      </button>
    </div>
  );
}
