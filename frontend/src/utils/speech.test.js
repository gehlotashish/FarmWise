import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTextForSpeech, mapSpeechErrorToMessage } from './speech.js';

describe('speech utility unit tests', () => {
  it('strips markdown symbols and HTML tags for natural speech output', () => {
    const cleaned = cleanTextForSpeech('**गेहूँ** की सिंचाई<br>1. `21 दिन` पर करें\n| कॉलम | मान |');
    assert.ok(!cleaned.includes('**'));
    assert.ok(!cleaned.includes('`'));
    assert.ok(!cleaned.includes('|'));
    assert.ok(!cleaned.includes('<br>'));
    assert.match(cleaned, /गेहूँ की सिंचाई/);
  });

  it('maps speech errors cleanly in Hindi and English', () => {
    assert.match(mapSpeechErrorToMessage('not-allowed', 'hi-IN'), /अनुमति/);
    assert.match(mapSpeechErrorToMessage('not-allowed', 'en-IN'), /permission/i);
    assert.equal(mapSpeechErrorToMessage('aborted', 'hi-IN'), '');
  });
});
