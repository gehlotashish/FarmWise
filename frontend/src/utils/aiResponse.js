/**
 * AI Response Normalization Utility
 *
 * Safely extracts text content from various AI API response formats.
 * Handles strings, objects, arrays, and edge cases without crashing.
 */

/**
 * Normalize AI response to a plain string
 * @param {*} response - The raw response from the AI API
 * @returns {string} - Normalized text content
 */
export const normalizeAIResponse = (response) => {
  // Handle null, undefined, empty
  if (response === null || response === undefined) {
    return '';
  }

  // If already a string, return as-is
  if (typeof response === 'string') {
    return response;
  }

  // If it's an object, try common content fields
  if (typeof response === 'object') {
    // Common API response formats
    if (response.content !== undefined) {
      return normalizeAIResponse(response.content);
    }
    if (response.message !== undefined) {
      return normalizeAIResponse(response.message);
    }
    if (response.text !== undefined) {
      return normalizeAIResponse(response.text);
    }
    if (response.response !== undefined) {
      return normalizeAIResponse(response.response);
    }
    if (response.answer !== undefined) {
      return normalizeAIResponse(response.answer);
    }
    if (response.output !== undefined) {
      return normalizeAIResponse(response.output);
    }
    if (response.result !== undefined) {
      return normalizeAIResponse(response.result);
    }

    // Handle array of content blocks (e.g., Anthropic format)
    if (Array.isArray(response)) {
      return response
        .map(item => normalizeAIResponse(item))
        .filter(text => text && text.trim().length > 0)
        .join('\n\n');
    }

    // Handle object with choices array (OpenAI format)
    if (response.choices && Array.isArray(response.choices)) {
      return response.choices
        .map(choice => normalizeAIResponse(choice))
        .filter(text => text && text.trim().length > 0)
        .join('\n\n');
    }

    // Handle choice object with message
    if (response.message && typeof response.message === 'object') {
      return normalizeAIResponse(response.message);
    }

    // Handle delta/partial responses (streaming)
    if (response.delta && typeof response.delta === 'object') {
      return normalizeAIResponse(response.delta);
    }

    // If object has no recognized fields, try to extract all string values
    const stringValues = Object.values(response)
      .filter(val => typeof val === 'string' && val.trim().length > 0);

    if (stringValues.length > 0) {
      return stringValues.join('\n\n');
    }

    // Last resort: JSON stringify but avoid circular refs
    try {
      return JSON.stringify(response, null, 2);
    } catch {
      return '[AI response could not be parsed]';
    }
  }

  // Handle arrays directly
  if (Array.isArray(response)) {
    return response
      .map(item => normalizeAIResponse(item))
      .filter(text => text && text.trim().length > 0)
      .join('\n\n');
  }

  // Fallback for any other type
  return String(response);
};

/**
 * Check if response is valid (has meaningful content)
 * @param {*} response - The raw response from the AI API
 * @returns {boolean} - True if response has usable content
 */
export const isValidAIResponse = (response) => {
  const normalized = normalizeAIResponse(response);
  return normalized.trim().length > 0;
};

/**
 * Get fallback message for empty/invalid responses
 * @returns {string} - User-friendly fallback message in Hindi
 */
export const getFallbackMessage = () => {
  return 'माफ़ करें, AI से जवाब प्राप्त नहीं हो सका। कृपया पुनः प्रयास करें या स्थानीय कृषि विशेषज्ञ से सलाह लें।';
};