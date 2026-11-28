import {
  DEVANAGARI_TO_ROMAN,
  ENGLISH_WORDS,
  ROMAN_TO_DEVANAGARI,
} from './dictionary.js';
import {
  devanagariToRomanRule,
  isDevanagariWord,
  isRomanWord,
  romanToDevanagariRule,
  shouldFallbackToOriginalRoman,
} from './rules.js';

/**
 * Multi-word phrase & grammar pattern rules for natural translation between:
 * - English <-> Nepali (Devanagari)
 * - English <-> Hindi (Devanagari)
 * - Nepali/Hindi (Roman or Devanagari) -> English
 * - Nepali <-> Hindi
 */

const B_START = '(?<![a-zA-Z\\u0900-\\u097F])';
const B_END = '(?![a-zA-Z\\u0900-\\u097F])';
const uPhrase = (pattern) => new RegExp(`${B_START}(?:${pattern})${B_END}`, 'giu');

// 1. Multi-word phrase replacements when translating TO English
const PHRASE_TO_ENGLISH = [
  // Greetings & polite phrases
  [uPhrase('kasto\\s+(?:xa|chha|cha)|कस्तो\\s+छ'), 'how is it'],
  [uPhrase('k\\s+(?:xa|chha|cha)\\s+khabar|ke\\s+(?:xa|chha|cha)\\s+khabar|के\\s+छ\\s+खबर'), 'how are things'],
  [uPhrase('sanchai\\s+hunuhuncha|सन्चै\\s+हुनुहुन्छ'), 'are you doing well'],
  [uPhrase('sabai\\s+thik\\s+(?:xa|chha|cha)|सबै\\s+ठिक\\s+छ|sab\\s+theek\\s+hai|सब\\s+ठीक\\s+है'), 'everything is fine'],
  [uPhrase('aaunu\\s+pardaina|आउनु\\s+पर्दैन'), 'no need to come'],
  [uPhrase('garnu\\s+pardaina|गर्नु\\s+पर्दैन'), 'no need to do'],
  [uPhrase('chinta\\s+nagarnu|चिन्ता\\s+नगर्नु|chinta\\s+mat\\s+karo|चिंता\\s+मत\\s+करो'), 'do not worry'],
  [uPhrase('kaha\\s+hunuhuncha|कहाँ\\s+हुनुहुन्छ|kaha\\s+ho|कहाँ\\s+हो'), 'where are you'],
  [uPhrase('khana\\s+khayau|खाना\\s+खायौ|khana\\s+khaya|खाना\\s+खाया'), 'did you eat'],
  [uPhrase('ma\\s+bholi\\s+(?:aauxu|aauchu|aauchhu)|म\\s+भोलि\\s+आउँछु'), 'I will come tomorrow'],
  [uPhrase('ma\\s+aaudai\\s+(?:xu|chu|chhu)|म\\s+आउँदै\\s+छु|main\\s+aa\\s+raha\\s+hu|मैं\\s+आ\\s+रहा\\s+हूँ'), 'I am coming'],
  [uPhrase('pathayeko\\s+(?:xu|chu|chhu)|पठाएको\\s+छु'), 'have sent'],
  [uPhrase('xittai\\s+pathaidinu|chittai\\s+pathaidinu|छिट्टै\\s+पठाइदिनु|jaldi\\s+bhejo|जल्दी\\s+भेजो'), 'please send soon'],
  [uPhrase('send\\s+garidinu\\s+please|please\\s+send\\s+garidinu|send\\s+गरिदिनु\\s+please|please\\s+send\\s+गरिदिनु'), 'please send'],
  [uPhrase('send\\s+garidinu|send\\s+gardinu|send\\s+गरिदिनु|send\\s+bhejo|bhej\\s+dijiye'), 'please send'],
  [uPhrase('check\\s+garidinu\\s+hai|check\\s+गरिदिनु\\s+है'), 'please check'],
  [uPhrase('check\\s+garidinu|check\\s+गरिदिनु|check\\s+garnu|check\\s+गर्नु'), 'please check'],
  [uPhrase('review\\s+garidinu\\s+la|review\\s+गरिदिनु\\s+ल|review\\s+garidinu|review\\s+गरिदिनु'), 'please review'],
  [uPhrase('call\\s+garnu\\s+hai|call\\s+गर्नु\\s+है|call\\s+garnu|call\\s+गर्नु|call\\s+karo'), 'please call'],
  [uPhrase('join\\s+garnuhos|join\\s+गर्नुहोस्|join\\s+garnu|join\\s+गर्नु'), 'please join'],
  [uPhrase('email\\s+(?:garxu|garchu|garchhu)|email\\s+गर्छु'), 'will email'],
  [uPhrase('ready\\s+(?:bhayo|vayo)|ready\\s+भयो|ready\\s+ho\\s+gaya'), 'is ready'],
  [uPhrase('fix\\s+(?:bhayo|vayo)|fix\\s+भयो|fix\\s+ho\\s+gaya'), 'is fixed'],
  [uPhrase('deploy\\s+(?:bhayo|vayo)|deploy\\s+भयो|deploy\\s+ho\\s+gaya'), 'is deployed'],
  [uPhrase('down\\s+(?:xaina|chhaina|chaina)|down\\s+छैन'), 'is not down'],
  [uPhrase('kal\\s+meeting\\s+(?:xa|chha|cha)|कल\\s+meeting\\s+छ|kal\\s+meeting\\s+hai|कल\\s+मीटिंग\\s+है'), 'tomorrow there is a meeting'],
  [uPhrase('bholi\\s+meeting\\s+(?:xa|chha|cha)|भोलि\\s+meeting\\s+छ|भोलि\\s+बैठक\\s+छ'), 'tomorrow there is a meeting'],
  [uPhrase('aaja\\s+meeting\\s+(?:xa|chha|cha)|आज\\s+meeting\\s+छ|aaj\\s+meeting\\s+hai'), 'today there is a meeting'],
  [uPhrase('meeting\\s+(?:xa|chha|cha)|meeting\\s+छ|बैठक\\s+छ|meeting\\s+hai|मीटिंग\\s+है'), 'there is a meeting'],
  [uPhrase('kasto\\s+ramro\\s+feature\\s+(?:xa|chha|cha)|कस्तो\\s+राम्रो\\s+feature\\s+छ'), 'what a great feature'],
  [uPhrase('kasto\\s+ramro|कस्तो\\s+राम्रो|bahut\\s+accha|बहुत\\s+अच्छा'), 'how nice'],
  [uPhrase('lunch\\s+(?:paxi|pachhi|pachi)|lunch\\s+पछि|lunch\\s+ke\\s+baad'), 'after lunch'],
  [new RegExp(`${B_START}(\\d+(?:am|pm|AM|PM)?)\\s*(?:ma|मा|baje|बजे)${B_END}`, 'giu'), 'at $1'],
  [uPhrase('office\\s+मा|office\\s+ma|office\\s+mein'), 'in the office'],
  [uPhrase('घर\\s+मा|ghar\\s+ma|ghar\\s+mein'), 'at home'],
  [uPhrase('आउनु\\s+हुन्छ|aaunu\\s+huncha|aaunu\\s+hunxa'), 'will you come'],
  [uPhrase('काम\\s+भयो|kaam\\s+bhayo|kaam\\s+ho\\s+gaya'), 'work is done'],
];

// 2. Multi-word phrase replacements when translating TO Nepali (Devanagari)
const PHRASE_TO_NEPALI = [
  [uPhrase('how\\s+are\\s+you(?:\\s+doing)?'), 'तपाईंलाई कस्तो छ'],
  [uPhrase('how\\s+is\\s+everything'), 'सबै कस्तो छ'],
  [uPhrase('everything\\s+is\\s+(?:fine|good|ok|okay)'), 'सबै ठिक छ'],
  [uPhrase('what\\s+are\\s+you\\s+doing'), 'तपाईं के गर्दै हुनुहुन्छ'],
  [uPhrase('where\\s+are\\s+you'), 'तपाईं कहाँ हुनुहुन्छ'],
  [uPhrase('when\\s+will\\s+you\\s+come'), 'तपाईं कहिले आउनुहुन्छ'],
  [uPhrase('i\\s+am\\s+coming'), 'म आउँदै छु'],
  [uPhrase('i\\s+will\\s+come\\s+tomorrow'), 'म भोलि आउँछु'],
  [uPhrase('see\\s+you\\s+tomorrow'), 'भोलि भेटौँला'],
  [uPhrase('see\\s+you\\s+soon'), 'छिट्टै भेटौँला'],
  [uPhrase('tomorrow\\s+there\\s+is\\s+a\\s+meeting|there\\s+is\\s+a\\s+meeting\\s+tomorrow|kal\\s+meeting\\s+(?:xa|chha|cha|hai)|bholi\\s+meeting\\s+(?:xa|chha|cha)|कल\\s+मीटिंग\\s+है'), 'भोलि बैठक छ'],
  [uPhrase('today\\s+there\\s+is\\s+a\\s+meeting|aaja\\s+meeting\\s+(?:xa|chha|cha)|aaj\\s+meeting\\s+hai'), 'आज बैठक छ'],
  [uPhrase('there\\s+is\\s+a\\s+meeting|meeting\\s+(?:xa|chha|cha|hai)'), 'बैठक छ'],
  [uPhrase('no\\s+need\\s+to\\s+come|aaunu\\s+pardaina'), 'आउनु पर्दैन'],
  [uPhrase('no\\s+need\\s+to\\s+worry'), 'चिन्ता लिनु पर्दैन'],
  [uPhrase("don't\\s+worry|do\\s+not\\s+worry|chinta\\s+mat\\s+karo"), 'चिन्ता नगर्नुहोस्'],
  [uPhrase('work\\s+from\\s+home'), 'घरबाटै काम'],
  [uPhrase('please\\s+send\\s+it'), 'कृपया यो पठाइदिनुहोस्'],
  [uPhrase('please\\s+send|send\\s+garidinu\\s+please|send\\s+garidinu|send\\s+गरिदिनु\\s+please|send\\s+गरिदिनु'), 'कृपया पठाइदिनुहोस्'],
  [uPhrase('please\\s+check|check\\s+garidinu\\s+hai|check\\s+garidinu|check\\s+गरिदिनु'), 'कृपया जाँच गर्नुहोस्'],
  [uPhrase('please\\s+join|join\\s+garnuhos|join\\s+गर्नुहोस्'), 'कृपया सामेल हुनुहोस्'],
  [uPhrase('please\\s+call|call\\s+garnu\\s+hai|call\\s+garnu'), 'कृपया फोन गर्नुहोस्'],
  [uPhrase('please\\s+review|review\\s+garidinu\\s+la|review\\s+garidinu'), 'कृपया समीक्षा गरिदिनुहोस्'],
  [uPhrase('on\\s+time|समय\\s+पर'), 'समयमा'],
  [uPhrase('right\\s+now'), 'अहिले'],
  [uPhrase('after\\s+lunch|lunch\\s+paxi|lunch\\s+ke\\s+baad'), 'खाजा पछि'],
  [uPhrase('good\\s+morning'), 'शुभ प्रभात'],
  [uPhrase('good\\s+night'), 'शुभ रात्री'],
  [uPhrase('good\\s+job'), 'राम्रो काम'],
  [uPhrase('thank\\s+you\\s+very\\s+much'), 'धेरै धेरै धन्यवाद'],
  [uPhrase('thank\\s+you'), 'धन्यवाद'],
  [uPhrase('i\\s+have\\s+sent'), 'मैले पठाएको छु'],
  [uPhrase('did\\s+you\\s+eat'), 'खाना खानुभयो'],
  [uPhrase("let's\\s+meet|chalo\\s+milte\\s+hain"), 'भेटौँ न'],
];

// 3. Multi-word phrase replacements when translating TO Hindi (Devanagari)
const PHRASE_TO_HINDI = [
  [uPhrase('how\\s+are\\s+you(?:\\s+doing)?|तपाईंलाई\\s+कस्तो\\s+छ'), 'आप कैसे हैं'],
  [uPhrase('how\\s+is\\s+everything'), 'सब कैसा है'],
  [uPhrase('everything\\s+is\\s+(?:fine|good|ok|okay)|sabai\\s+thik\\s+(?:xa|chha|cha)|सबै\\s+ठिक\\s+छ'), 'सब ठीक है'],
  [uPhrase('what\\s+are\\s+you\\s+doing'), 'आप क्या कर रहे हैं'],
  [uPhrase('where\\s+are\\s+you'), 'आप कहाँ हैं'],
  [uPhrase('when\\s+will\\s+you\\s+come'), 'आप कब आएंगे'],
  [uPhrase('i\\s+am\\s+coming'), 'मैं आ रहा हूँ'],
  [uPhrase('i\\s+will\\s+come\\s+tomorrow'), 'मैं कल आऊँगा'],
  [uPhrase('see\\s+you\\s+tomorrow'), 'कल मिलते हैं'],
  [uPhrase('see\\s+you\\s+soon'), 'जल्दी मिलते हैं'],
  [uPhrase('tomorrow\\s+there\\s+is\\s+a\\s+meeting|there\\s+is\\s+a\\s+meeting\\s+tomorrow|kal\\s+meeting\\s+(?:xa|chha|cha|hai)|bholi\\s+meeting\\s+(?:xa|chha|cha)|भोलि\\s+meeting\\s+छ|भोलि\\s+बैठक\\s+छ'), 'कल मीटिंग है'],
  [uPhrase('today\\s+there\\s+is\\s+a\\s+meeting|aaja\\s+meeting\\s+(?:xa|chha|cha)'), 'आज मीटिंग है'],
  [uPhrase('there\\s+is\\s+a\\s+meeting|meeting\\s+(?:xa|chha|cha)|बैठक\\s+छ'), 'मीटिंग है'],
  [uPhrase('no\\s+need\\s+to\\s+come|aaunu\\s+pardaina|आउनु\\s+पर्दैन'), 'आने की ज़रूरत नहीं है'],
  [uPhrase('no\\s+need\\s+to\\s+worry'), 'चिंता की कोई बात नहीं'],
  [uPhrase("don't\\s+worry|do\\s+not\\s+worry"), 'चिंता मत करो'],
  [uPhrase('work\\s+from\\s+home'), 'घर से काम'],
  [uPhrase('please\\s+send\\s+it'), 'कृपया इसे भेज दीजिए'],
  [uPhrase('please\\s+send|send\\s+garidinu\\s+please|send\\s+garidinu|send\\s+गरिदिनु\\s+please|send\\s+गरिदिनु'), 'कृपया भेज दीजिए'],
  [uPhrase('please\\s+check|check\\s+garidinu\\s+hai|check\\s+garidinu|check\\s+गरिदिनु'), 'कृपया जाँच करें'],
  [uPhrase('please\\s+join|join\\s+garnuhos|join\\s+गर्नुहोस्'), 'कृपया जुड़ें'],
  [uPhrase('please\\s+call|call\\s+garnu\\s+hai|call\\s+garnu'), 'कृपया कॉल करें'],
  [uPhrase('please\\s+review|review\\s+garidinu\\s+la|review\\s+garidinu'), 'कृपया समीक्षा करें'],
  [uPhrase('on\\s+time|samayama|समयमा'), 'समय पर'],
  [uPhrase('right\\s+now'), 'अभी'],
  [uPhrase('after\\s+lunch|lunch\\s+paxi|lunch\\s+पछि'), 'लंच के बाद'],
  [uPhrase('good\\s+morning'), 'सुप्रभात'],
  [uPhrase('good\\s+night'), 'शुभ रात्रि'],
  [uPhrase('good\\s+job'), 'बहुत बढ़िया काम'],
  [uPhrase('thank\\s+you\\s+very\\s+much'), 'बहुत बहुत धन्यवाद'],
  [uPhrase('thank\\s+you'), 'धन्यवाद'],
  [uPhrase('i\\s+have\\s+sent'), 'मैंने भेज दिया है'],
  [uPhrase('did\\s+you\\s+eat'), 'क्या आपने खाना खाया'],
  [uPhrase("let's\\s+meet"), 'चलो मिलते हैं'],
];

// 4. Word-level Nepali/Hindi (Roman & Devanagari) -> English map
export const WORD_TO_ENGLISH = new Map([
  // Verbs & auxiliaries
  ['xa', 'is'], ['chha', 'is'], ['cha', 'is'], ['छ', 'is'],
  ['xu', 'am'], ['chhu', 'am'], ['chu', 'am'], ['छु', 'am'],
  ['xau', 'are'], ['chhau', 'are'], ['chau', 'are'], ['छौ', 'are'],
  ['xan', 'are'], ['chhan', 'are'], ['chan', 'are'], ['छन्', 'are'],
  ['xaina', 'is not'], ['chhaina', 'is not'], ['chaina', 'is not'], ['छैन', 'is not'],
  ['thiyo', 'was'], ['thyo', 'was'], ['थियो', 'was'],
  ['thiyena', 'was not'], ['थिएन', 'was not'],
  ['ho', 'is'], ['हो', 'is'],
  ['haina', 'is not'], ['hoina', 'is not'], ['होइन', 'is not'],
  ['huncha', 'okay'], ['hunchha', 'okay'], ['hunxa', 'okay'], ['हुन्छ', 'okay'],
  ['hudaina', 'will not work'], ['हुँदैन', 'will not work'],
  ['bhayo', 'done'], ['vayo', 'done'], ['bho', 'done'], ['भयो', 'done'],
  ['bhayena', 'not done'], ['vayena', 'not done'], ['भएन', 'not done'],
  ['garidinu', 'please do'], ['gardinu', 'please do'], ['garidinus', 'please do'], ['गरिदिनु', 'please do'],
  ['garnu', 'do'], ['garna', 'to do'], ['गर्नु', 'do'],
  ['garnuhos', 'please do'], ['garnus', 'please do'], ['गर्नुहोस्', 'please do'],
  ['garxu', 'will do'], ['garchu', 'will do'], ['garchhu', 'will do'], ['गर्छु', 'will do'],
  ['garxa', 'does'], ['garcha', 'does'], ['garchha', 'does'], ['गर्छ', 'does'],
  ['gareko', 'did'], ['गरेको', 'did'],
  ['garyo', 'did'], ['गर्यो', 'did'],
  ['pathaidinu', 'please send'], ['pathaidinus', 'please send'], ['पठाइदिनु', 'please send'],
  ['pathaunu', 'send'], ['पठाउनु', 'send'],
  ['pathayeko', 'sent'], ['पठाएको', 'sent'],
  ['pathauxu', 'will send'], ['पठाउँछु', 'will send'],
  ['aaunu', 'come'], ['aau', 'come'], ['आउनु', 'come'],
  ['aaunuhos', 'please come'], ['आउनुहोस्', 'please come'],
  ['aauxu', 'will come'], ['aauchu', 'will come'], ['आउँछु', 'will come'],
  ['aauxa', 'comes'], ['आउँछ', 'comes'],
  ['aayo', 'came'], ['आयो', 'came'],
  ['janu', 'go'], ['jau', 'go'], ['जानु', 'go'],
  ['janxu', 'will go'], ['जान्छु', 'will go'],
  ['gayo', 'went'], ['गयो', 'went'],
  ['hernu', 'look'], ['hera', 'look'], ['हेर्नु', 'look'],
  ['bhannu', 'say'], ['bhana', 'tell'], ['भन्नु', 'say'],
  ['sunnu', 'listen'], ['suna', 'listen'], ['सुन्नु', 'listen'],
  ['khanu', 'eat'], ['khana', 'food'], ['खानु', 'eat'], ['खाना', 'food'],
  ['khayo', 'ate'], ['खायो', 'ate'],
  ['basnu', 'sit'], ['basa', 'sit'], ['बस्नु', 'sit'],
  ['sakiyo', 'finished'], ['सकियो', 'finished'],
  ['milxa', 'works'], ['मिल्छ', 'works'],
  ['mildaina', 'cannot'], ['मिल्दैन', 'cannot'],
  ['parxa', 'must'], ['पर्छ', 'must'],
  ['pardaina', 'no need'], ['पर्दैन', 'no need'],
  ['chahinxa', 'needed'], ['चाहिन्छ', 'needed'],
  ['bujhe', 'understood'], ['bujhyo', 'understood'], ['बुझेँ', 'understood'],
  ['thaha', 'know'], ['थाहा', 'know'],
  ['magyo', 'asked for'], ['माग्यो', 'asked for'],
  ['bhetau', 'let us meet'], ['bhetaula', 'see you'], ['भेटौँला', 'see you'],

  // Time words
  ['kal', 'tomorrow'], ['कल', 'tomorrow'],
  ['bholi', 'tomorrow'], ['voli', 'tomorrow'], ['भोलि', 'tomorrow'],
  ['aaja', 'today'], ['aaj', 'today'], ['आज', 'today'],
  ['hijo', 'yesterday'], ['हिजो', 'yesterday'],
  ['parsi', 'day after tomorrow'], ['पर्सि', 'day after tomorrow'],
  ['ahile', 'right now'], ['aile', 'right now'], ['अहिले', 'right now'],
  ['abhi', 'right now'], ['अभी', 'right now'],
  ['paxi', 'later'], ['pachhi', 'later'], ['pachi', 'later'], ['पछि', 'later'],
  ['agadi', 'before'], ['अगाडि', 'before'],
  ['xittai', 'soon'], ['chittai', 'soon'], ['chhitai', 'soon'], ['छिट्टै', 'soon'],
  ['jaldi', 'quickly'], ['जल्दी', 'quickly'],
  ['dhilo', 'late'], ['ढिलो', 'late'],
  ['bihana', 'morning'], ['बिहान', 'morning'], ['subah', 'morning'], ['सुबह', 'morning'],
  ['beluka', 'evening'], ['sanjha', 'evening'], ['बेलुका', 'evening'], ['shaam', 'evening'], ['शाम', 'evening'],
  ['raati', 'night'], ['rati', 'night'], ['राति', 'night'], ['raat', 'night'], ['रात', 'night'],
  ['samaya', 'time'], ['समय', 'time'],
  ['samayama', 'on time'], ['समयमा', 'on time'],
  ['bela', 'time'], ['बेला', 'time'],

  // Pronouns & People
  ['ma', 'I'], ['म', 'I'],
  ['maile', 'I'], ['मैले', 'I'],
  ['mero', 'my'], ['मेरो', 'my'],
  ['malai', 'to me'], ['मलाई', 'to me'],
  ['hami', 'we'], ['हामी', 'we'],
  ['hamro', 'our'], ['हाम्रो', 'our'],
  ['hamilai', 'to us'], ['हामीलाई', 'to us'],
  ['timi', 'you'], ['तिमी', 'you'],
  ['timro', 'your'], ['तिम्रो', 'your'],
  ['timilai', 'to you'], ['तिमीलाई', 'to you'],
  ['tapai', 'you'], ['tapain', 'you'], ['तपाईं', 'you'],
  ['tapaiko', 'your'], ['तपाईंको', 'your'],
  ['tapailai', 'to you'], ['तपाईंलाई', 'to you'],
  ['hajur', 'yes'], ['hjr', 'yes'], ['हजुर', 'yes'],
  ['uha', 'he/she'], ['उहाँ', 'he/she'],
  ['uni', 'he/she'], ['उनी', 'he/she'],
  ['yo', 'this'], ['यो', 'this'],
  ['tyo', 'that'], ['त्यो', 'that'],
  ['sabai', 'all'], ['सबै', 'all'],
  ['sathi', 'friend'], ['saathi', 'friend'], ['साथी', 'friend'],
  ['dai', 'brother'], ['daju', 'brother'], ['दाइ', 'brother'],
  ['didi', 'sister'], ['दिदी', 'sister'],
  ['bhai', 'brother'], ['vai', 'brother'], ['भाइ', 'brother'], ['भाई', 'brother'],
  ['bahini', 'sister'], ['baini', 'sister'], ['बहिनी', 'sister'],
  ['aama', 'mother'], ['आमा', 'mother'],
  ['buba', 'father'], ['बुबा', 'father'],
  ['manxe', 'person'], ['manchhe', 'person'], ['मान्छे', 'person'],
  ['yaar', 'friend'], ['yar', 'friend'], ['यार', 'friend'],
  ['dost', 'friend'], ['दोस्त', 'friend'],

  // Question words
  ['ke', 'what'], ['के', 'what'], ['kya', 'what'], ['क्या', 'what'],
  ['kasto', 'how'], ['कस्तो', 'how'], ['kaise', 'how'], ['कैसे', 'how'],
  ['kasari', 'how'], ['कसरी', 'how'],
  ['kaha', 'where'], ['kahan', 'where'], ['कहाँ', 'where'],
  ['kahile', 'when'], ['kaile', 'when'], ['कहिले', 'when'], ['kab', 'when'], ['कब', 'when'],
  ['kina', 'why'], ['किन', 'why'], ['kyun', 'why'], ['kyu', 'why'], ['क्यों', 'why'],
  ['kati', 'how much'], ['कति', 'how much'],
  ['ko', 'who'], ['को', 'who'],
  ['kun', 'which'], ['कुन', 'which'],

  // Adjectives, Greetings, Particles
  ['ramro', 'good'], ['राम्रो', 'good'],
  ['ramrari', 'well'], ['राम्ररी', 'well'],
  ['ramailo', 'fun'], ['रमाइलो', 'fun'],
  ['naramro', 'bad'], ['नराम्रो', 'bad'],
  ['thik', 'fine'], ['theek', 'fine'], ['ठिक', 'fine'], ['ठीक', 'fine'],
  ['sanchai', 'well'], ['सन्चै', 'well'],
  ['ekdam', 'very'], ['एकदम', 'very'],
  ['dherai', 'very much'], ['धेरै', 'very much'],
  ['thorai', 'a little'], ['ali', 'a bit'], ['थोरै', 'a little'],
  ['naya', 'new'], ['नयाँ', 'new'],
  ['purano', 'old'], ['पुरानो', 'old'],
  ['thulo', 'big'], ['ठूलो', 'big'],
  ['sano', 'small'], ['सानो', 'small'],
  ['sajilo', 'easy'], ['सजिलो', 'easy'],
  ['garo', 'difficult'], ['गाह्रो', 'difficult'],
  ['namaste', 'hello'], ['namaskar', 'hello'], ['नमस्ते', 'hello'],
  ['dhanyabad', 'thank you'], ['dhanyavaad', 'thank you'], ['धन्यवाद', 'thank you'],
  ['kripaya', 'please'], ['कृपया', 'please'],
  ['huss', 'okay'], ['hus', 'okay'], ['हस्', 'okay'],
  ['la', 'okay'], ['ल', 'okay'],
  ['hai', 'okay'], ['है', 'is'],
  ['ra', 'and'], ['र', 'and'], ['aur', 'and'], ['और', 'and'],
  ['tara', 'but'], ['तर', 'but'], ['lekin', 'but'], ['लेकिन', 'but'],
  ['pani', 'also'], ['पनि', 'also'], ['bhi', 'also'], ['भी', 'also'],
  ['ki', 'or'], ['कि', 'or'],
  ['le', ''], ['ले', ''], // Ergative marker (no direct word in English)
  ['sanga', 'with'], ['सँग', 'with'], ['saath', 'with'], ['साथ', 'with'],
  ['lai', 'to'], ['लाई', 'to'],
  ['bata', 'from'], ['बाट', 'from'],
  ['dekhi', 'since'], ['देखि', 'since'],
  ['samma', 'until'], ['सम्म', 'until'],
  ['lagi', 'for'], ['लागि', 'for'], ['liye', 'for'], ['लिए', 'for'],
  ['barema', 'about'], ['बारेमा', 'about'],
  ['bhitra', 'inside'], ['भित्र', 'inside'],
  ['bahira', 'outside'], ['बाहिर', 'outside'],
  ['mathi', 'above'], ['माथि', 'above'],
  ['tala', 'below'], ['तल', 'below'],
  ['yaha', 'here'], ['यहाँ', 'here'],
  ['tyaha', 'there'], ['त्यहाँ', 'there'],

  // Nouns
  ['khabar', 'news'], ['खबर', 'news'],
  ['kura', 'matter'], ['कुरा', 'matter'], ['baat', 'matter'], ['बात', 'matter'],
  ['kaam', 'work'], ['kam', 'work'], ['काम', 'work'],
  ['ghar', 'home'], ['घर', 'home'],
  ['bazar', 'market'], ['बजार', 'market'],
  ['chiya', 'tea'], ['चिया', 'tea'], ['chai', 'tea'], ['चाय', 'tea'],
  ['bhat', 'meal'], ['भात', 'meal'],
  ['paisa', 'money'], ['पैसा', 'money'],
  ['bato', 'way'], ['बाटो', 'way'],
  ['thaun', 'place'], ['thau', 'place'], ['ठाउँ', 'place'],
  ['din', 'day'], ['दिन', 'day'],
  ['hapta', 'week'], ['हप्ता', 'week'],
  ['mahina', 'month'], ['महिना', 'month'],
  ['barsa', 'year'], ['वर्ष', 'year'],
  ['suru', 'start'], ['सुरु', 'start'],
  ['banda', 'closed'], ['बन्द', 'closed'],
  ['khulla', 'open'], ['खुल्ला', 'open'],
  ['kehi', 'something'], ['केही', 'something'],
  ['aru', 'other'], ['अरु', 'other'],
  ['बैठक', 'meeting'], ['मीटिंग', 'meeting'],

  // Hindi words
  ['accha', 'good'], ['achha', 'good'], ['अच्छा', 'good'],
  ['nahi', 'not'], ['nahin', 'not'], ['नहीं', 'not'],
  ['haan', 'yes'], ['han', 'yes'], ['हाँ', 'yes'],
  ['hain', 'are'], ['हैं', 'are'],
  ['tha', 'was'], ['था', 'was'],
  ['thi', 'was'], ['थी', 'was'],
  ['hoga', 'will be'], ['होगा', 'will be'],
  ['karo', 'do'], ['karna', 'to do'], ['करो', 'do'],
  ['kiya', 'did'], ['किया', 'did'],
  ['dedo', 'give'], ['देदो', 'give'],
  ['lelo', 'take'], ['लेलो', 'take'],
  ['bhejo', 'send'], ['bhejna', 'send'], ['bhejdo', 'send'], ['भेजो', 'send'],
  ['chalo', 'let us go'], ['चलो', 'let us go'],
  ['dekho', 'look'], ['देखो', 'look'],
  ['bolo', 'speak'], ['batao', 'tell'], ['बोलो', 'speak'],
  ['suno', 'listen'], ['सुनो', 'listen'],
  ['milte', 'meet'], ['मिलते', 'meet'],
  ['main', 'I'], ['mai', 'I'], ['मैं', 'I'],
  ['mera', 'my'], ['meri', 'my'], ['मेरा', 'my'],
  ['mujhe', 'to me'], ['मुझे', 'to me'],
  ['hum', 'we'], ['हम', 'we'],
  ['hamara', 'our'], ['हमारा', 'our'],
  ['tum', 'you'], ['तुम', 'you'],
  ['tumhara', 'your'], ['तुम्हारा', 'your'],
  ['aap', 'you'], ['आप', 'you'],
  ['aapka', 'your'], ['आपका', 'your'],
  ['yeh', 'this'], ['ye', 'this'], ['यह', 'this'],
  ['woh', 'that'], ['wo', 'that'], ['वह', 'that'],
  ['bahut', 'very'], ['bohot', 'very'], ['बहुत', 'very'],
  ['thoda', 'a little'], ['थोड़ा', 'a little'],
  ['ab', 'now'], ['अब', 'now'],
  ['phir', 'again'], ['fir', 'again'], ['फिर', 'again'],
  ['mat', 'do not'], ['मत', 'do not'],
  ['sahi', 'right'], ['सही', 'right'],
]);

// 5. Word-level English / Hindi -> Nepali (Devanagari) map
export const WORD_TO_NEPALI = new Map([
  ['i', 'म'], ['me', 'मलाई'], ['my', 'मेरो'], ['we', 'हामी'], ['our', 'हाम्रो'],
  ['you', 'तपाईं'], ['your', 'तपाईंको'], ['he', 'उहाँ'], ['she', 'उहाँ'], ['they', 'उनीहरू'],
  ['this', 'यो'], ['that', 'त्यो'], ['here', 'यहाँ'], ['there', 'त्यहाँ'],
  ['is', 'छ'], ['am', 'छु'], ['are', 'छन्'], ['was', 'थियो'], ['were', 'थिए'],
  ['not', 'छैन'], ['no', 'होइन'], ['yes', 'हजुर'], ['yeah', 'हजुर'],
  ['ok', 'हुन्छ'], ['okay', 'हुन्छ'], ['sure', 'पक्कै'], ['fine', 'ठिक'],
  ['hello', 'नमस्ते'], ['hi', 'नमस्ते'], ['hey', 'नमस्ते'], ['bye', 'नमस्ते'],
  ['please', 'कृपया'], ['plz', 'कृपया'], ['pls', 'कृपया'],
  ['thanks', 'धन्यवाद'], ['thank', 'धन्यवाद'], ['sorry', 'माफ गर्नुहोस्'],
  ['today', 'आज'], ['tomorrow', 'भोलि'], ['yesterday', 'हिजो'], ['now', 'अहिले'],
  ['later', 'पछि'], ['soon', 'छिट्टै'], ['morning', 'बिहान'], ['evening', 'बेलुका'], ['night', 'राति'],
  ['time', 'समय'], ['day', 'दिन'], ['week', 'हप्ता'], ['month', 'महिना'], ['year', 'वर्ष'],
  ['meeting', 'बैठक'], ['meetings', 'बैठकहरू'],
  ['office', 'कार्यालय'], ['home', 'घर'], ['work', 'काम'], ['job', 'काम'],
  ['send', 'पठाइदिनुहोस्'], ['sent', 'पठायो'],
  ['check', 'जाँच गर्नुहोस्'], ['checked', 'जाँच गरियो'],
  ['join', 'सामेल हुनुहोस्'], ['call', 'फोन गर्नुहोस्'],
  ['come', 'आउनुहोस्'], ['coming', 'आउँदै'], ['came', 'आयो'],
  ['go', 'जानुहोस्'], ['going', 'जाँदै'], ['went', 'गयो'],
  ['eat', 'खानुहोस्'], ['food', 'खाना'], ['water', 'पानी'], ['tea', 'चिया'], ['coffee', 'कफी'],
  ['lunch', 'खाजा'], ['dinner', 'बेलुकाको खाना'], ['breakfast', 'नास्ता'],
  ['good', 'राम्रो'], ['great', 'उत्तम'], ['nice', 'राम्रो'], ['bad', 'नराम्रो'],
  ['new', 'नयाँ'], ['old', 'पुरानो'], ['big', 'ठूलो'], ['small', 'सानो'],
  ['easy', 'सजिलो'], ['fast', 'छिटो'], ['slow', 'ढिलो'], ['late', 'ढिलो'], ['early', 'चाँडो'],
  ['urgent', 'जरुरी'], ['important', 'महत्त्वपूर्ण'], ['ready', 'तयार'],
  ['done', 'भयो'], ['finished', 'सकियो'], ['fix', 'ठिक'], ['fixed', 'ठिक भयो'],
  ['friend', 'साथी'], ['friends', 'साथीहरू'], ['bro', 'भाइ'], ['brother', 'भाइ'], ['sister', 'दिदी'],
  ['sir', 'सर'], ['team', 'टोली'], ['client', 'ग्राहक'],
  ['file', 'फाइल'], ['report', 'प्रतिवेदन'], ['project', 'परियोजना'],
  ['ticket', 'टिकट'], ['feature', 'विशेषता'], ['server', 'सर्भर'], ['update', 'अपडेट'],
  ['email', 'इमेल'], ['message', 'सन्देश'], ['money', 'पैसा'], ['problem', 'समस्या'], ['help', 'मद्दत'],
  ['what', 'के'], ['how', 'कस्तो'], ['where', 'कहाँ'], ['when', 'कहिले'], ['why', 'किन'], ['who', 'को'],
  ['and', 'र'], ['but', 'तर'], ['or', 'वा'], ['with', 'सँग'], ['for', 'लागि'], ['from', 'बाट'],
  ['after', 'पछि'], ['before', 'अगाडि'], ['all', 'सबै'], ['very', 'धेरै'],
  // Hindi -> Nepali equivalents
  ['कल', 'भोलि'], ['kal', 'भोलि'], ['अभी', 'अहिले'], ['abhi', 'अहिले'],
  ['जल्दी', 'छिट्टै'], ['jaldi', 'छिट्टै'], ['क्या', 'के'], ['kya', 'के'],
  ['कैसे', 'कस्तो'], ['kaise', 'कस्तो'], ['कब', 'कहिले'], ['kab', 'कहिले'],
  ['क्यों', 'किन'], ['kyun', 'किन'], ['अच्छा', 'राम्रो'], ['accha', 'राम्रो'],
  ['नहीं', 'छैन'], ['nahi', 'छैन'], ['हाँ', 'हजुर'], ['haan', 'हजुर'],
  ['मैं', 'म'], ['main', 'म'], ['मेरा', 'मेरो'], ['mera', 'मेरो'],
  ['हम', 'हामी'], ['hum', 'हामी'], ['तुम', 'तिमी'], ['tum', 'तिमी'],
  ['आप', 'तपाईं'], ['aap', 'तपाईं'], ['आपका', 'तपाईंको'], ['aapka', 'तपाईंको'],
  ['भेजो', 'पठाइदिनुहोस्'], ['bhejo', 'पठाइदिनुहोस्'], ['करो', 'गर्नुहोस्'], ['karo', 'गर्नुहोस्'],
  ['दोस्त', 'साथी'], ['dost', 'साथी'], ['लेकिन', 'तर'], ['lekin', 'तर'],
  ['और', 'र'], ['aur', 'र'], ['भी', 'पनि'], ['bhi', 'पनि'], ['बहुत', 'धेरै'], ['bahut', 'धेरै'],
]);

// 6. Word-level English / Nepali -> Hindi (Devanagari) map
export const WORD_TO_HINDI = new Map([
  ['i', 'मैं'], ['me', 'मुझे'], ['my', 'मेरा'], ['we', 'हम'], ['our', 'हमारा'],
  ['you', 'आप'], ['your', 'आपका'], ['he', 'वह'], ['she', 'वह'], ['they', 'वे'],
  ['this', 'यह'], ['that', 'वह'], ['here', 'यहाँ'], ['there', 'वहाँ'],
  ['is', 'है'], ['am', 'हूँ'], ['are', 'हैं'], ['was', 'था'], ['were', 'थे'],
  ['not', 'नहीं'], ['no', 'नहीं'], ['yes', 'हाँ'], ['yeah', 'हाँ'],
  ['ok', 'ठीक है'], ['okay', 'ठीक है'], ['sure', 'ज़रूर'], ['fine', 'ठीक'],
  ['hello', 'नमस्ते'], ['hi', 'नमस्ते'], ['hey', 'नमस्ते'], ['bye', 'अलविदा'],
  ['please', 'कृपया'], ['plz', 'कृपया'], ['pls', 'कृपया'],
  ['thanks', 'धन्यवाद'], ['thank', 'धन्यवाद'], ['sorry', 'माफ़ कीजिए'],
  ['today', 'आज'], ['tomorrow', 'कल'], ['yesterday', 'कल'], ['now', 'अभी'],
  ['later', 'बाद में'], ['soon', 'जल्दी'], ['morning', 'सुबह'], ['evening', 'शाम'], ['night', 'रात'],
  ['time', 'समय'], ['day', 'दिन'], ['week', 'हफ़्ता'], ['month', 'महीना'], ['year', 'साल'],
  ['meeting', 'मीटिंग'], ['meetings', 'मीटिंग्स'],
  ['office', 'ऑफिस'], ['home', 'घर'], ['work', 'काम'], ['job', 'काम'],
  ['send', 'भेजें'], ['sent', 'भेजा'],
  ['check', 'जाँच करें'], ['checked', 'जाँच किया'],
  ['join', 'जुड़ें'], ['call', 'कॉल करें'],
  ['come', 'आइए'], ['coming', 'आ रहा'], ['came', 'आया'],
  ['go', 'जाइए'], ['going', 'जा रहा'], ['went', 'गया'],
  ['eat', 'खाइए'], ['food', 'खाना'], ['water', 'पानी'], ['tea', 'चाय'], ['coffee', 'कॉफ़ी'],
  ['lunch', 'लंच'], ['dinner', 'डिनर'], ['breakfast', 'नाश्ता'],
  ['good', 'अच्छा'], ['great', 'बहुत बढ़िया'], ['nice', 'अच्छा'], ['bad', 'बुरा'],
  ['new', 'नया'], ['old', 'पुराना'], ['big', 'बड़ा'], ['small', 'छोटा'],
  ['easy', 'आसान'], ['fast', 'तेज़'], ['slow', 'धीमा'], ['late', 'देर'], ['early', 'जल्दी'],
  ['urgent', 'ज़रूरी'], ['important', 'महत्वपूर्ण'], ['ready', 'तैयार'],
  ['done', 'हो गया'], ['finished', 'पूरा हुआ'], ['fix', 'ठीक'], ['fixed', 'ठीक हो गया'],
  ['friend', 'दोस्त'], ['friends', 'दोस्त'], ['bro', 'भाई'], ['brother', 'भाई'], ['sister', 'बहन'],
  ['sir', 'सर'], ['team', 'टीम'], ['client', 'क्लाइंट'],
  ['file', 'फ़ाइल'], ['report', 'रिपोर्ट'], ['project', 'प्रोजेक्ट'],
  ['ticket', 'टिकट'], ['feature', 'फ़ीचर'], ['server', 'सर्वर'], ['update', 'अपडेट'],
  ['email', 'ईमेल'], ['message', 'संदेश'], ['money', 'पैसा'], ['problem', 'समस्या'], ['help', 'मदद'],
  ['what', 'क्या'], ['how', 'कैसे'], ['where', 'कहाँ'], ['when', 'कब'], ['why', 'क्यों'], ['who', 'कौन'],
  ['and', 'और'], ['but', 'लेकिन'], ['or', 'या'], ['with', 'के साथ'], ['for', 'के लिए'], ['from', 'से'],
  ['after', 'के बाद'], ['before', 'से पहले'], ['all', 'सब'], ['very', 'बहुत'],
  // Nepali -> Hindi equivalents
  ['भोलि', 'कल'], ['bholi', 'कल'], ['voli', 'कल'],
  ['हिजो', 'कल'], ['hijo', 'कल'],
  ['अहिले', 'अभी'], ['ahile', 'अभी'], ['aile', 'अभी'],
  ['छिट्टै', 'जल्दी'], ['xittai', 'जल्दी'], ['chittai', 'जल्दी'],
  ['छ', 'है'], ['xa', 'है'], ['chha', 'है'], ['cha', 'है'],
  ['छु', 'हूँ'], ['xu', 'हूँ'], ['chhu', 'हूँ'],
  ['छैन', 'नहीं है'], ['xaina', 'नहीं है'], ['chhaina', 'नहीं है'],
  ['हो', 'है'], ['ho', 'है'], ['होइन', 'नहीं है'], ['haina', 'नहीं है'],
  ['हुन्छ', 'ठीक है'], ['huncha', 'ठीक है'], ['hunxa', 'ठीक है'],
  ['भयो', 'हो गया'], ['bhayo', 'हो गया'], ['vayo', 'हो गया'],
  ['गरिदिनु', 'कर दीजिए'], ['garidinu', 'कर दीजिए'], ['गर्नु', 'करना'], ['garnu', 'करना'],
  ['गर्नुहोस्', 'कीजिए'], ['garnuhos', 'कीजिए'], ['गर्छु', 'करूँगा'], ['garxu', 'करूँगा'],
  ['पठाइदिनु', 'भेज दीजिए'], ['pathaidinu', 'भेज दीजिए'], ['पठाएको', 'भेजा'], ['pathayeko', 'भेजा'],
  ['आउनु', 'आना'], ['aaunu', 'आना'], ['आउँछु', 'आऊँगा'], ['aauxu', 'आऊँगा'],
  ['पर्दैन', 'ज़रूरत नहीं है'], ['pardaina', 'ज़रूरत नहीं है'],
  ['माग्यो', 'माँगा'], ['magyo', 'माँगा'],
  ['बिहान', 'सुबह'], ['bihana', 'सुबह'], ['बेलुका', 'शाम'], ['beluka', 'शाम'],
  ['समयमा', 'समय पर'], ['samayama', 'समय पर'],
  ['म', 'मैं'], ['ma', 'मैं'], ['मैले', 'मैंने'], ['maile', 'मैंने'],
  ['मेरो', 'मेरा'], ['mero', 'मेरा'], ['मलाई', 'मुझे'], ['malai', 'मुझे'],
  ['हामी', 'हम'], ['hami', 'हम'], ['हाम्रो', 'हमारा'], ['hamro', 'हमारा'],
  ['तिमी', 'तुम'], ['timi', 'तुम'], ['तपाईं', 'आप'], ['tapai', 'आप'],
  ['तपाईंको', 'आपका'], ['tapaiko', 'आपका'], ['हजुर', 'जी'], ['hajur', 'जी'],
  ['सबै', 'सब'], ['sabai', 'सब'], ['साथी', 'दोस्त'], ['sathi', 'दोस्त'],
  ['के', 'क्या'], ['ke', 'क्या'], ['कस्तो', 'कैसा'], ['kasto', 'कैसा'],
  ['कहिले', 'कब'], ['kahile', 'कब'], ['किन', 'क्यों'], ['kina', 'क्यों'],
  ['राम्रो', 'अच्छा'], ['ramro', 'अच्छा'], ['ठिक', 'ठीक'], ['thik', 'ठीक'],
  ['धेरै', 'बहुत'], ['dherai', 'बहुत'], ['नयाँ', 'नया'], ['naya', 'नया'],
  ['र', 'और'], ['ra', 'और'], ['तर', 'लेकिन'], ['tara', 'लेकिन'],
  ['पनि', 'भी'], ['pani', 'भी'], ['सँग', 'के साथ'], ['sanga', 'के साथ'],
  ['चिया', 'चाय'], ['chiya', 'चाय'], ['पछि', 'के बाद'], ['paxi', 'के बाद'],
]);

/**
 * Translates any message (English, Roman Nepali/Hindi, Devanagari Nepali/Hindi, or mixed code-switch)
 * into the requested target language: 'english' | 'nepali' | 'hindi'.
 */
export function translateText(text, targetLanguage, tokenizeFn) {
  if (typeof text !== 'string' || !text.trim()) {
    return {
      text: text || '',
      originalText: text || '',
      targetPreference: targetLanguage,
      isConverted: false,
      tokens: [],
    };
  }

  const lang = String(targetLanguage).toLowerCase();
  let working = text;

  // Step 1: Apply multi-word phrase & grammar rules first
  const phraseRules =
    lang === 'english'
      ? PHRASE_TO_ENGLISH
      : lang === 'nepali'
        ? PHRASE_TO_NEPALI
        : PHRASE_TO_HINDI;

  for (const [pattern, replacement] of phraseRules) {
    working = working.replace(pattern, replacement);
  }

  // Step 2: Tokenize and translate remaining individual words
  const rawTokens = tokenizeFn(working);
  const tokens = rawTokens.map((rawToken) => {
    const { raw, category } = rawToken;

    if (category !== 'word') {
      return {
        original: raw,
        converted: raw,
        category,
        confidence: 1.0,
        source: 'passthrough',
      };
    }

    const lower = raw.toLowerCase();

    if (lang === 'english') {
      const eng = WORD_TO_ENGLISH.get(lower) ?? WORD_TO_ENGLISH.get(raw);
      if (eng !== undefined) {
        return {
          original: raw,
          converted: eng,
          category: 'translated',
          confidence: 0.95,
          source: 'dictionary',
        };
      }
      if (isDevanagariWord(raw)) {
        const romanized = DEVANAGARI_TO_ROMAN.get(raw) || devanagariToRomanRule(raw);
        return {
          original: raw,
          converted: romanized,
          category: 'untranslated',
          confidence: 0.65,
          source: 'rule',
        };
      }
      if (ENGLISH_WORDS.has(lower) || shouldFallbackToOriginalRoman(raw)) {
        return {
          original: raw,
          converted: raw,
          category: 'english',
          confidence: 1.0,
          source: 'passthrough',
        };
      }
      return {
        original: raw,
        converted: raw,
        category: 'untranslated',
        confidence: 0.5,
        source: 'passthrough',
      };
    }

    if (lang === 'nepali') {
      const nep =
        WORD_TO_NEPALI.get(lower) ??
        WORD_TO_NEPALI.get(raw) ??
        ROMAN_TO_DEVANAGARI.get(lower);
      if (nep) {
        return {
          original: raw,
          converted: nep,
          category: 'translated',
          confidence: 0.95,
          source: 'dictionary',
        };
      }
      if (isRomanWord(raw) && !ENGLISH_WORDS.has(lower) && !shouldFallbackToOriginalRoman(raw)) {
        const dev = romanToDevanagariRule(raw);
        return {
          original: raw,
          converted: dev,
          category: 'transliterated',
          confidence: 0.78,
          source: 'rule',
        };
      }
      return {
        original: raw,
        converted: raw,
        category: 'word',
        confidence: 1.0,
        source: 'passthrough',
      };
    }

    if (lang === 'hindi') {
      const hin =
        WORD_TO_HINDI.get(lower) ??
        WORD_TO_HINDI.get(raw) ??
        ROMAN_TO_DEVANAGARI.get(lower);
      if (hin) {
        return {
          original: raw,
          converted: hin,
          category: 'translated',
          confidence: 0.95,
          source: 'dictionary',
        };
      }
      if (isRomanWord(raw) && !ENGLISH_WORDS.has(lower) && !shouldFallbackToOriginalRoman(raw)) {
        const dev = romanToDevanagariRule(raw);
        return {
          original: raw,
          converted: dev,
          category: 'transliterated',
          confidence: 0.78,
          source: 'rule',
        };
      }
      return {
        original: raw,
        converted: raw,
        category: 'word',
        confidence: 1.0,
        source: 'passthrough',
      };
    }

    return {
      original: raw,
      converted: raw,
      category: 'word',
      confidence: 1.0,
      source: 'passthrough',
    };
  });

  // Join and clean up any double spaces caused by empty ergative particles (like 'le')
  const joined = tokens
    .map((t) => t.converted)
    .join('')
    .replace(/ {2,}/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .trim();

  return {
    text: joined,
    originalText: text,
    targetPreference: lang,
    isConverted: joined !== text,
    tokens,
  };
}

const TRANSLATION_CACHE_MAX = 500;
const translationCache = new Map();

const TARGET_LANG_CODE = {
  english: 'en',
  nepali: 'ne',
  hindi: 'hi',
};

/**
 * Asynchronous translation helper for 'english', 'nepali', and 'hindi'.
 * Pre-normalizes code-switched Roman Nepali/Hindi slang (xa -> छ, garidinu -> गरिदिनु)
 * and uses a fast neural translation pass with an LRU cache, falling back
 * deterministically to the local dictionary/phrase translator if offline.
 */
export async function translateTextAsync(text, targetLanguage, convertSyncFn) {
  const localResult = convertSyncFn(text, targetLanguage);
  const lang = String(targetLanguage || 'original').toLowerCase();
  const tl = TARGET_LANG_CODE[lang];

  if (!tl || typeof text !== 'string' || !text.trim()) {
    return localResult;
  }

  const cacheKey = `${lang}:::${text}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  // Fast-path for 'english' when every token was cleanly translated by phrase/dictionary rules
  if (lang === 'english') {
    const hasUntranslated = localResult.tokens.some((t) => t.category === 'untranslated');
    if (!hasUntranslated && localResult.isConverted) {
      translationCache.set(cacheKey, localResult);
      return localResult;
    }
  }

  // Detect whether the text contains Romanized Nepali/Hindi vocabulary
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  const hasRomanIndicWords = words.some(
    (w) => ROMAN_TO_DEVANAGARI.has(w) && !ENGLISH_WORDS.has(w)
  );

  // Prepare clean text for neural translation:
  // Only convert Romanized Nepali/Hindi words to Devanagari when Roman Indic words are present.
  // Never corrupt pure English or pure Devanagari sentences with partial word replacements.
  let preparedText = text;
  if (hasRomanIndicWords) {
    let temp = text;
    if (lang === 'english') {
      for (const [pattern, replacement] of PHRASE_TO_ENGLISH) {
        temp = temp.replace(pattern, replacement);
      }
    }
    preparedText = convertSyncFn(temp, 'devanagari').text;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(
      preparedText
    )}`;

    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (response.ok) {
      const data = await response.json().catch(() => null);
      if (Array.isArray(data?.[0])) {
        const translated = data[0]
          .map((segment) => (Array.isArray(segment) ? segment[0] || '' : ''))
          .join('')
          .trim();

        if (translated) {
          const finalResult = {
            ...localResult,
            text: translated,
            originalText: text,
            targetPreference: lang,
            isConverted: translated.toLowerCase() !== text.trim().toLowerCase(),
          };
          if (translationCache.size >= TRANSLATION_CACHE_MAX) {
            const oldestKey = translationCache.keys().next().value;
            if (oldestKey) translationCache.delete(oldestKey);
          }
          translationCache.set(cacheKey, finalResult);
          return finalResult;
        }
      }
    }
  } catch {
    // Primary API timed out or rate-limited
  }

  // Secondary fallback: MyMemory public API
  try {
    const mmController = new AbortController();
    const mmTimer = setTimeout(() => mmController.abort(), 2500);
    const sourcePair = lang === 'english' ? 'autodetect|en' : `autodetect|${tl}`;
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(sourcePair)}`;
    const mmResponse = await fetch(mmUrl, {
      method: 'GET',
      signal: mmController.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(mmTimer);

    if (mmResponse.ok) {
      const mmData = await mmResponse.json().catch(() => null);
      const mmText = mmData?.responseData?.translatedText;
      if (
        typeof mmText === 'string' &&
        mmText.trim() &&
        !mmText.includes('MYMEMORY WARNING') &&
        !mmText.includes('QUERY LENGTH LIMIT EXCEEDED')
      ) {
        const finalResult = {
          ...localResult,
          text: mmText.trim(),
          originalText: text,
          targetPreference: lang,
          isConverted: mmText.trim().toLowerCase() !== text.trim().toLowerCase(),
        };
        if (translationCache.size >= TRANSLATION_CACHE_MAX) {
          const oldestKey = translationCache.keys().next().value;
          if (oldestKey) translationCache.delete(oldestKey);
        }
        translationCache.set(cacheKey, finalResult);
        return finalResult;
      }
    }
  } catch {
    // Secondary API offline or timed out
  }

  translationCache.set(cacheKey, localResult);
  return localResult;
}

