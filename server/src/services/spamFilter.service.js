/**
 * Spam and Abuse Filter Service
 * Detects harmful content, phishing URLs, financial scams, harassment,
 * and abusive language in English, Nepali, and Hindi.
 */

// 1. Phishing & Malicious Links Patterns
const SUSPICIOUS_TLDS = /\.(xyz|top|click|live|loan|work|zip|gq|cf|ml|ga|tk|surf|cam|beauty|monster|icu|bar|rest)\b/i;
const IP_URL_REGEX = /\bhttps?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(?::\d+)?(?:[/?#]\S*)?/i;
const DECEPTIVE_SUBDOMAINS = /\b(paypal|apple|google|facebook|instagram|microsoft|netflix|binance|metamask|whatsapp)\.[a-z0-9-]+\.[a-z]{2,}/i;
const PHISHING_KEYWORDS_IN_URL = /\bhttps?:\/\/\S*(login|signin|verify|security-update|claim-reward|free-crypto|banking-alert|update-password)\S*/i;

// 2. Financial Scams & Fraud Patterns
const SCAM_PATTERNS = [
  /\b(double your (money|crypto|investment|bitcoin)|guaranteed (returns?|profit)|send me \$\d+ and get \$\d+)\b/i,
  /\b(you (have )?won \$\d+|congratulations!? you won \$\d+|claim your prize|lottery winner|jackpot winner)\b/i,
  /\b(wire money|send crypto to (this )?wallet|airdrop claim free|free robux|free v-bucks)\b/i,
  /\b(share your otp|send me your otp|tell me your otp|otp pathaunu|otp dinu|password pathaunu|atm pin)\b/i,
  /\b(earn \$\d+ (daily|weekly|per hour) from home|whatsapp this number to earn)\b/i,
];

// 3. Abusive & Threatening Language / Hate Speech Patterns
const ABUSE_PATTERNS = [
  /\b(i will kill you|i('ll| will) murder you|go die|go kill yourself|die bitch|hope you die)\b/i,
  /\b(threat to your life|watch your back|you will pay for this with your life)\b/i,
  /\b(maridinchu|ta lai marxu|ta lai thik parchu|moros ta|hatya garxu)\b/i,
  /\b(teri maa ki|teri behen ki|randi|mc|bc|madarchod|bhosdike|bhenchod)\b/i,
];

// 4. Excessive Repetitive Flood / Spam Pattern
const REPETITIVE_FLOOD = /(.)\1{14,}/; // Same character repeated 15+ times
const REPEATED_PHRASE_SPAM = /\b(\w+(?:\s+\w+)?)\b(?:\s+\1\b){4,}/i; // Same phrase repeated 5+ times

/**
 * Analyzes message content and returns safety evaluation.
 * @param {string} text - Message content to inspect
 * @returns {Object} Safety assessment result
 */
export const analyzeMessageContent = (text = '') => {
  if (typeof text !== 'string' || !text.trim()) {
    return {
      isHarmful: false,
      category: 'none',
      severity: 'none',
      confidence: 0,
      reason: '',
      label: '',
    };
  }

  const cleanText = text.trim();

  // Check 1: Phishing & Malicious URLs
  if (IP_URL_REGEX.test(cleanText)) {
    return {
      isHarmful: true,
      category: 'phishing',
      severity: 'high',
      confidence: 0.95,
      reason: 'Contains an unverified direct IP web link often associated with phishing.',
      label: 'Suspicious IP Link',
    };
  }

  if (DECEPTIVE_SUBDOMAINS.test(cleanText)) {
    return {
      isHarmful: true,
      category: 'phishing',
      severity: 'high',
      confidence: 0.92,
      reason: 'Contains a deceptive domain impersonating a well-known brand.',
      label: 'Deceptive Phishing Link',
    };
  }

  if (PHISHING_KEYWORDS_IN_URL.test(cleanText) && SUSPICIOUS_TLDS.test(cleanText)) {
    return {
      isHarmful: true,
      category: 'phishing',
      severity: 'high',
      confidence: 0.9,
      reason: 'Contains a suspicious domain with account-harvesting keywords.',
      label: 'Suspected Phishing',
    };
  }

  // Check 2: Financial Scams & Fraud
  for (const scamPattern of SCAM_PATTERNS) {
    if (scamPattern.test(cleanText)) {
      return {
        isHarmful: true,
        category: 'scam',
        severity: 'high',
        confidence: 0.88,
        reason: 'Detected potential financial scam, fraudulent offer, or credential/OTP solicitation.',
        label: 'Potential Financial Scam',
      };
    }
  }

  // Check 3: Abusive & Threatening Content
  for (const abusePattern of ABUSE_PATTERNS) {
    if (abusePattern.test(cleanText)) {
      return {
        isHarmful: true,
        category: 'abuse',
        severity: 'high',
        confidence: 0.9,
        reason: 'Detected violent threats, severe harassment, or abusive language.',
        label: 'Abusive / Threatening Content',
      };
    }
  }

  // Check 4: Repetitive Flood Spam
  if (REPETITIVE_FLOOD.test(cleanText) || REPEATED_PHRASE_SPAM.test(cleanText)) {
    return {
      isHarmful: true,
      category: 'spam',
      severity: 'medium',
      confidence: 0.85,
      reason: 'Detected repetitive text flooding or excessive copy-paste spam.',
      label: 'Spam Message',
    };
  }

  return {
    isHarmful: false,
    category: 'none',
    severity: 'none',
    confidence: 0,
    reason: '',
    label: '',
  };
};

