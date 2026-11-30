/**
 * Browser Speech-to-Text (Web Speech API) & Text-to-Speech utilities
 * Supports Hindi (hi-IN), English (en-IN), and Hinglish conversational input with graceful fallbacks.
 */

export const getSpeechRecognitionClass = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

export const isSttSupported = () => Boolean(getSpeechRecognitionClass());

export const isTtsSupported = () => (
  typeof window !== 'undefined'
  && 'speechSynthesis' in window
  && typeof window.SpeechSynthesisUtterance !== 'undefined'
);

export const cleanTextForSpeech = (text = '') => {
  if (typeof text !== 'string') return '';
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|/g, ', ')
    .replace(/^\s*[-:|]{3,}\s*$/gm, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[#>*\-•]+\s*/gm, '')
    .replace(/[*#]/g, '')
    .replace(/\n{2,}/g, '। ')
    .replace(/\n/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

export const mapSpeechErrorToMessage = (errorCode, lang = 'hi-IN') => {
  const isEn = String(lang || '').toLowerCase().startsWith('en');
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return isEn
        ? 'Microphone permission was denied. Please allow mic access in your browser settings or type your question.'
        : 'माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र सेटिंग से माइक अनुमति दें या टाइप करके पूछें।';
    case 'audio-capture':
      return isEn
        ? 'No working microphone was detected on this device.'
        : 'डिवाइस पर सक्रिय माइक्रोफ़ोन नहीं मिला। कृपया माइक जांचें या टाइप करके पूछें।';
    case 'no-speech':
      return isEn
        ? 'No voice detected. Please speak clearly near the microphone and try again.'
        : 'कोई आवाज़ सुनाई नहीं दी। कृपया माइक के पास स्पष्ट बोलकर पुनः प्रयास करें।';
    case 'network':
      return isEn
        ? 'Voice recognition needs an active internet connection. Please check your network.'
        : 'आवाज़ पहचानने के लिए इंटरनेट कनेक्शन आवश्यक है। कृपया नेटवर्क जांचें।';
    case 'aborted':
      return '';
    default:
      return isEn
        ? 'Could not capture voice cleanly. Please try again or type your question.'
        : 'आवाज़ पहचानने में समस्या आई। कृपया पुनः प्रयास करें या टाइप करके पूछें।';
  }
};

export const startSpeechRecognition = ({
  lang = 'hi-IN',
  interimResults = true,
  onInterim,
  onResult,
  onError,
  onEnd,
} = {}) => {
  const SpeechRecognition = getSpeechRecognitionClass();
  if (!SpeechRecognition) {
    const unsupportedMsg = mapSpeechErrorToMessage('unsupported', lang);
    onError?.(unsupportedMsg, 'unsupported');
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = interimResults;
  recognition.maxAlternatives = 1;

  let finished = false;
  let lastTranscript = '';

  recognition.onresult = (event) => {
    let combined = '';
    let isFinal = false;

    for (let i = 0; i < event.results.length; i += 1) {
      const segment = event.results[i]?.[0]?.transcript || '';
      combined += segment;
      if (event.results[i].isFinal) {
        isFinal = true;
      }
    }

    const cleaned = combined.trim();
    lastTranscript = cleaned;
    if (cleaned) {
      onInterim?.(cleaned);
    }
    if (isFinal && cleaned && !finished) {
      finished = true;
      onResult?.(cleaned);
    }
  };

  recognition.onerror = (event) => {
    const code = event?.error || 'unknown';
    const message = mapSpeechErrorToMessage(code, lang);
    finished = true;
    if (message) {
      onError?.(message, code);
    }
  };

  recognition.onend = () => {
    if (!finished && lastTranscript) {
      finished = true;
      onResult?.(lastTranscript);
    }
    onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    onError?.(mapSpeechErrorToMessage('unknown', lang), 'start-failed');
    return null;
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // ignore if already stopped
      }
    },
    abort: () => {
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    },
  };
};

let activeSpeechRunId = 0;

export const stopSpeaking = () => {
  activeSpeechRunId += 1;
  if (isTtsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
};

const pickVoiceForLang = (lang = 'hi-IN') => {
  if (!isTtsSupported()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const target = String(lang).toLowerCase();
  const shortLang = target.split('-')[0];

  return (
    voices.find((v) => v.lang.toLowerCase() === target)
    || voices.find((v) => v.lang.toLowerCase().startsWith(shortLang))
    || null
  );
};

const chunkSpeechText = (text) => {
  const sentences = text
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return [text];

  const chunks = [];
  let buffer = '';
  for (const s of sentences) {
    if ((buffer ? `${buffer} ${s}` : s).length <= 180) {
      buffer = buffer ? `${buffer} ${s}` : s;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = s;
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
};

export const speakText = (rawText, {
  lang = 'hi-IN',
  rate = 0.96,
  onStart,
  onEnd,
  onError,
} = {}) => {
  if (!isTtsSupported()) {
    onError?.('आपके ब्राउज़र में टेक्स्ट-टू-स्पीच समर्थित नहीं है।');
    return () => {};
  }

  const speakable = cleanTextForSpeech(rawText);
  if (!speakable) {
    onEnd?.();
    return () => {};
  }

  stopSpeaking();
  const runId = activeSpeechRunId;
  const chunks = chunkSpeechText(speakable);
  const voice = pickVoiceForLang(lang);

  let index = 0;
  onStart?.();

  const speakNext = () => {
    if (runId !== activeSpeechRunId) return;
    if (index >= chunks.length) {
      onEnd?.();
      return;
    }

    const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
    utterance.lang = lang;
    utterance.rate = rate;
    if (voice) utterance.voice = voice;

    utterance.onend = () => {
      if (runId !== activeSpeechRunId) return;
      index += 1;
      speakNext();
    };

    utterance.onerror = () => {
      if (runId !== activeSpeechRunId) return;
      onError?.('ऑडियो चलाने में समस्या आई।');
      onEnd?.();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      onError?.('ऑडियो चलाने में समस्या आई।');
      onEnd?.();
    }
  };

  speakNext();

  return () => {
    if (runId === activeSpeechRunId) {
      stopSpeaking();
    }
  };
};
