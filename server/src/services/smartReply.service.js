/**
 * Smart Reply Service
 * Generates contextually relevant short suggested replies (smart replies)
 * supporting English, Devanagari Nepali/Hindi, and Romanized Nepali/Hindi.
 */

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const ROMAN_NEP_PATTERNS = [
  /\b(kasto|sanchai|sanchai chau|k cha|k gardai|khabar|bato|bhetaun|kahile|kaha|huncha|hudaina|garam|garnu|bhayo|aaja|bholi|dhanyabad|dhanyabaad|hajur|tapai|timi|ramro|thik cha|busy chu|ghar mai)\b/i,
];

/**
 * Detect script/language context: 'devanagari', 'roman_nep', or 'english'
 */
export const detectLanguageMode = (text = '') => {
  if (DEVANAGARI_REGEX.test(text)) return 'devanagari';
  if (ROMAN_NEP_PATTERNS.some((p) => p.test(text))) return 'roman_nep';
  return 'english';
};

/**
 * Intent-based rule definitions with responses across language modes.
 */
const INTENT_RULES = [
  // 1. Greetings
  {
    pattern: /\b(hi|hello|hey|yo|sup|good morning|good evening|good afternoon)\b/i,
    devanagariPattern: /(नमस्ते|नमस्कार|सुप्रभात|हेलो|हाई)/,
    romanNepPattern: /\b(namaste|namaskar|hello|hey)\b/i,
    replies: {
      english: ['Hey! How are you?', 'Hello! What’s up?', 'Hi there! 👋'],
      devanagari: ['नमस्ते! कस्तो छ?', 'हजुर, नमस्ते!', 'नमस्ते! के छ खबर?'],
      roman_nep: ['Namaste! Kasto cha?', 'Hello! K cha khabar?', 'Sanchai chau?'],
    },
  },

  // 2. How are you / Status inquiry
  {
    pattern: /\b(how are you|how're you|how is it going|how's it going|what are you doing|what's up|sup|doing well)\b/i,
    devanagariPattern: /(कस्तो छ|के छ खबर|सञ्चै छ|के गर्दै|सन्चै छ|सबै ठिक)/,
    romanNepPattern: /\b(kasto cha|kasto chha|k cha|k gardai|sanchai chau|sanchai|kaise ho)\b/i,
    replies: {
      english: ['I’m doing great, thanks!', 'All good here! How about you?', 'Pretty busy today!'],
      devanagari: ['सबै ठीक छ, तपाईँको?', 'म ठीक छु, धन्यवाद!', 'अलि व्यस्त छु आज'],
      roman_nep: ['Thik cha, tapai ko?', 'Sab thik cha! Timro ni?', 'Halka busy chu aaja'],
    },
  },

  // 3. Availability / Can we meet / Call / Meet
  {
    pattern: /\b(are you free|are you available|can we talk|can we meet|can you call|free now|got a minute|call me|zoom|google meet)\b/i,
    devanagariPattern: /(फुर्सद छ|भेट्न सकिन्छ|कल गर्न|कुरा गर्न मिल्छ|फ्री छ)/,
    romanNepPattern: /\b(free chau|free cha|bhetaun|call gara|kura garnu|milcha|call garna milcha)\b/i,
    replies: {
      english: ['Yes, I’m free!', 'In a meeting right now, will call later', 'Can we connect in 15 mins?'],
      devanagari: ['हजुर, फुर्सद छ!', 'अहिले अलि व्यस्त छु, पछि कल गर्छु', '१५ मिनेटमा कुरा गरौँ न'],
      roman_nep: ['Hajur, free chu!', 'Aahile ali busy chu, pachi garxu', '15 min ma kura garam la'],
    },
  },

  // 4. Time, Location & Arrival
  {
    pattern: /\b(where are you|when will you reach|what time|eta|running late|arrived|location)\b/i,
    devanagariPattern: /(कहाँ हुनुहुन्छ|कहाँ छौ|कहिले आउँछौ|कहिले पुग्छौ|कति बजे)/,
    romanNepPattern: /\b(kaha chau|kaha xau|kahile aauchau|kahile pugchau|kati baje|bato ma)\b/i,
    replies: {
      english: ['On my way!', 'Almost there, 5 mins!', 'Will be a bit late, sorry!'],
      devanagari: ['बाटोमै छु!', '५ मिनेटमा पुग्छु!', 'अलि ढिलो हुन्छ, माफ गर्नुहोस्!'],
      roman_nep: ['Bato mai chu!', '5 min ma pugchu!', 'Ali dhilo huncha hai'],
    },
  },

  // 5. Task / Work / File / Progress
  {
    pattern: /\b(did you finish|is it done|is it ready|did you send|check the file|updates?|progress|status)\b/i,
    devanagariPattern: /(काम सकियो|तयार भयो|पठाउनु भयो|चेक गर्नुभयो|अपडेट)/,
    romanNepPattern: /\b(sakiyo|ready bhayo|pathayeu|check gareu|update k cha)\b/i,
    replies: {
      english: ['Yes, all done! Sent it over', 'Working on it now, almost ready', 'Will update you shortly'],
      devanagari: ['हजुर, सकियो! पठाइसकेँ', 'गर्दैछु, केही बेरमा पठाउँछु', 'हेरेर अपडेट दिन्छु है'],
      roman_nep: ['Hajur, sakiyo! Pathaidisake', 'Gardai chu, ali ber ma pathauchu', 'Check garera update dinchu'],
    },
  },

  // 6. Gratitude / Thanks
  {
    pattern: /\b(thank you|thanks|thx|ty|appreciate it|grateful|many thanks)\b/i,
    devanagariPattern: /(धन्यवाद|धेरै धेरै धन्यवाद|आभार)/,
    romanNepPattern: /\b(dhanyabad|dhanyabaad|thank you|thanks)\b/i,
    replies: {
      english: ['You’re welcome! 😊', 'Anytime! Happy to help', 'No problem at all!'],
      devanagari: ['स्वागत छ! 😊', 'खुशी लाग्यो, कुनै समस्या छैन!', 'हजुर, सधैँ स्वागत छ!'],
      roman_nep: ['Swagatam! 😊', 'Khusi lagyo!', 'No problem at all!'],
    },
  },

  // 7. Agreement / Confirmation
  {
    pattern: /\b(sounds good|deal|agreed|cool|perfect|noted|alright|fine)\b/i,
    devanagariPattern: /(हुन्छ|ठिक छ|राम्रो|पक्का|सहमति)/,
    romanNepPattern: /\b(huncha|thik cha|pakka|ramro|cool)\b/i,
    replies: {
      english: ['Sounds like a plan! 👍', 'Great, see you then!', 'Perfect!'],
      devanagari: ['हुन्छ, धन्यवाद! 👍', 'राम्रो, पछि कुरा गरौँ!', 'पक्का, हुन्छ!'],
      roman_nep: ['Sounds good! 👍', 'Huncha, pachi kura garam', 'Great!'],
    },
  },

  // 8. Apology
  {
    pattern: /\b(sorry|my bad|apologies|excuse me|forgive me)\b/i,
    devanagariPattern: /(माफ गर्नुहोस्|सरी|माफी|केही छैन)/,
    romanNepPattern: /\b(sorry|maaf garnu|my bad)\b/i,
    replies: {
      english: ['No worries at all!', 'It’s totally fine, don’t stress!', 'All good! 👍'],
      devanagari: ['चिन्ता नगर्नुहोस्!', 'केही छैन, ठीक छ!', 'कुनै समस्या छैन! 👍'],
      roman_nep: ['No problem at all!', 'Kehi chaina, chill!', 'All good! 👍'],
    },
  },

  // 9. Goodbyes / Good night
  {
    pattern: /\b(bye|goodbye|see you|good night|gn|cya|take care|talk later)\b/i,
    devanagariPattern: /(शुभ रात्रि|बाइ|पछि भेटौँला|ख्याल राख्नुहोला)/,
    romanNepPattern: /\b(bye|good night|gn|pachi bhetaula|take care)\b/i,
    replies: {
      english: ['Bye! Take care! 👋', 'Good night! 🌙', 'Talk to you later!'],
      devanagari: ['बाइ! आफ्नो ख्याल राख्नुहोला! 👋', 'शुभ रात्रि! 🌙', 'पछि भेटौँला!'],
      roman_nep: ['Bye! Take care! 👋', 'Good night! 🌙', 'Pachi kura garamla!'],
    },
  },

  // 10. General Questions (ending with ? or starting with question word)
  {
    pattern: /(\?|^(who|what|where|when|why|which|how|can|could|would|will|is|are|do|does)\b)/i,
    devanagariPattern: /(\?|के|कहिले|कहाँ|किन|कसरी)/,
    romanNepPattern: /(\?|kina|kasari|kun|kasto)/i,
    replies: {
      english: ['Yes, definitely!', 'Let me check and get back to you', 'Not sure yet'],
      devanagari: ['हजुर, पक्कै पनि!', 'म हेरेर खबर गर्छु है', 'अझै निश्चित छैन'],
      roman_nep: ['Hajur, huncha!', 'Ma check garera bhanchu la', 'Pakka chaina ajhai'],
    },
  },
];

const DEFAULT_FALLBACKS = {
  english: ['Sounds good!', 'Okay, got it 👍', 'Will let you know!'],
  devanagari: ['हुन्छ, ठीक छ 👍', 'बुझेँ, धन्यवाद!', 'म पछि खबर गर्छु'],
  roman_nep: ['Huncha, thik cha 👍', 'Bujhe, dhanyabad!', 'Pachi khabar garchu la'],
};

/**
 * Generate smart short replies for a given message text.
 * @param {string} text - The incoming message content
 * @param {Object} [options]
 * @param {string} [options.forcedLanguage] - Force language mode ('english', 'devanagari', 'roman_nep')
 * @returns {string[]} Array of 3 short suggested answers
 */
export const generateSmartReplies = (text = '', options = {}) => {
  const cleanText = (typeof text === 'string' ? text : '').trim();
  if (!cleanText) {
    return DEFAULT_FALLBACKS.english;
  }

  const lang = options.forcedLanguage || detectLanguageMode(cleanText);

  // Check matched intent
  for (const rule of INTENT_RULES) {
    let matched = false;

    if (lang === 'devanagari' && rule.devanagariPattern && rule.devanagariPattern.test(cleanText)) {
      matched = true;
    } else if (lang === 'roman_nep' && rule.romanNepPattern && rule.romanNepPattern.test(cleanText)) {
      matched = true;
    } else if (rule.pattern && rule.pattern.test(cleanText)) {
      matched = true;
    }

    if (matched && rule.replies[lang]) {
      return rule.replies[lang].slice(0, 3);
    }
  }

  return DEFAULT_FALLBACKS[lang] || DEFAULT_FALLBACKS.english;
};

