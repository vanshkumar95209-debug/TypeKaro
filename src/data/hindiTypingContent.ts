import type {
  Difficulty,
  HindiKeyboardLayout,
  HindiTestContentOptions,
} from '../types/game';
import { HINDI_PASSAGES } from './hindiPassages';
import { drawFromPersistentDeck, shuffleItems } from '../lib/shuffleDeck';

const HINDI_PASSAGE_DECK_KEY = 'typekaro_hindi_passage_deck_v1';
const HINDI_WORD_DECK_KEY = 'typekaro_hindi_word_deck_v1';

/**
 * Simple non-matra / basic Hindi words (ideal for Beginner Mangal practice)
 */
const SIMPLE_WORDS: string[] = [
  'कमल', 'नमक', 'कलम', 'सड़क', 'नगर', 'समय', 'भवन', 'जगत', 'मदन', 'पवन',
  'रमन', 'कदम', 'अमन', 'चमक', 'दमन', 'गरम', 'नरम', 'परम', 'सरल', 'फल',
  'जल', 'नल', 'मन', 'धन', 'तन', 'वन', 'जन', 'रथ', 'पथ', 'मत',
  'सब', 'अब', 'जब', 'तब', 'कब', 'यह', 'वह', 'हम', 'तुम', 'पर',
  'कर', 'धर', 'भर', 'डर', 'घर', 'वर', 'नहर', 'लहर', 'शहर', 'कहर',
  'ठहर', 'पहन', 'बहन', 'सहन', 'दहन', 'चमन', 'गगन', 'मगन', 'लगन', 'नयन',
  'वचन', 'भजन', 'शरण', 'चरण', 'मरण', 'करण', 'हरण', 'बरगद', 'शरबत', 'अदरक',
  'कसरत', 'दमकल', 'हलचल', 'पनघट', 'उपकन', 'अचकन', 'थरमस', 'सलगम', 'बरतन', 'अजगर',
  'महल', 'टहल', 'पहल', 'फसल', 'अकल', 'नकल', 'सफल', 'दखल', 'वजन', 'कथन',
];

/**
 * Rich Intermediate Hindi vocabulary with standard matras (ा ि ी ु ू े ै ो ौ ं ँ)
 */
const INTERMEDIATE_WORDS: string[] = [
  'भारत', 'विकास', 'शिक्षा', 'सरकार', 'योजना', 'समाज', 'जीवन', 'आकाश', 'धरती', 'सूरज',
  'चाँदनी', 'नदी', 'पहाड़', 'सागर', 'बाजार', 'किताब', 'कागज', 'विद्यालय', 'परिवार', 'दोस्ती',
  'मेहनत', 'सफलता', 'हिम्मत', 'आशा', 'भरोसा', 'सपना', 'आजादी', 'कानून', 'अधिकार', 'कर्तव्य',
  'नागरिक', 'गाँव', 'किसान', 'खेत', 'अनाज', 'बारिश', 'मौसम', 'हवा', 'पानी', 'बिजली',
  'सड़कें', 'गाड़ी', 'रेलवे', 'यात्रा', 'स्टेशन', 'टिकट', 'हवाई', 'जहाज', 'बगीचा', 'फूल',
  'पौधा', 'जंगल', 'पक्षी', 'कविता', 'कहानी', 'भाषा', 'लिपि', 'समाचार', 'अखबार', 'रेडियो',
  'मोबाइल', 'कंप्यूटर', 'इंटरनेट', 'तकनीक', 'सुविधा', 'सुरक्षा', 'स्वास्थ्य', 'भोजन', 'अस्पताल', 'दवाई',
  'खेलकूद', 'क्रिकेट', 'मैदान', 'खिलाड़ी', 'जीत', 'हार', 'कोशिश', 'लक्ष्य', 'अभ्यास', 'गति',
  'सटीकता', 'धैर्य', 'अनुशासन', 'ईमानदारी', 'सच्चाई', 'दया', 'प्रेम', 'शांति', 'एकता', 'संस्कृति',
  'त्योहार', 'दीपावली', 'होली', 'संगीत', 'कला', 'चित्र', 'सिनेमा', 'अध्यापक', 'छात्र', 'परीक्षा',
  'परिणाम', 'नौकरी', 'वेतन', 'कार्यालय', 'विभाग', 'अधिकारी', 'मंत्री', 'संसद', 'चुनाव', 'लोकतंत्र',
];

/**
 * Advanced / Pro Hindi & Gov Exam vocabulary (conjuncts, formal administrative Hindi)
 */
const PRO_WORDS: string[] = [
  'प्रशासनिक', 'संविधान', 'अधिनियम', 'न्यायालय', 'पर्यावरण', 'संरक्षण', 'अर्थव्यवस्था', 'प्रौद्योगिकी',
  'अनुसंधान', 'प्रशिक्षण', 'मूल्यांकन', 'प्रतियोगिता', 'उपलब्धि', 'जिम्मेदारी', 'स्वावलंबन', 'अंतर्राष्ट्रीय',
  'राष्ट्रीय', 'संस्थान', 'संगठन', 'समितियाँ', 'निर्णय', 'प्रस्ताव', 'संशोधन', 'अधिसूचना',
  'क्रियान्वयन', 'पर्यवेक्षण', 'सशक्तिकरण', 'पारदर्शिता', 'जवाबदेही', 'सदभाव', 'सहिष्णुता', 'सद्भावना',
  'वैज्ञानिक', 'आविष्कार', 'अभियांत्रिकी', 'चिकित्सा', 'विश्वविद्यालय', 'पुस्तकालय', 'प्रयोगशाला', 'उद्योगपति',
  'निर्यात', 'आयात', 'बुनियादी', 'परियोजना', 'समन्वय', 'संतुलन', 'स्थिरता', 'समृद्धि',
  'पंजीकरण', 'सत्यापन', 'आवेदन', 'अभ्यर्थी', 'चयनित', 'नियुक्ति', 'स्थानांतरण', 'पदोन्नति',
  'वेतनमान', 'भत्ता', 'लेखापरीक्षा', 'बजट', 'राजस्व', 'मुद्रास्फीति', 'औद्योगिक', 'डिजिटलीकरण',
  'अभिलेख', 'पत्राचार', 'ज्ञापन', 'परिपत्र', 'आदेशानुसार', 'सर्वसम्मति', 'प्रभावशाली', 'दृष्टिकोण',
  'संप्रेषण', 'अवधारणा', 'परिस्थितिकी', 'जैवविविधता', 'नवीकरणीय', 'ऊर्जा', 'स्थायित्व', 'जागरूकता',
  'महत्वपूर्ण', 'आवश्यकता', 'संभावनाएँ', 'चुनौतियाँ', 'समाधान', 'व्यापक', 'सुनिश्चित', 'समर्पित',
];

/**
 * Dedicated conjunct / संयुक्त अक्षर pool (क्ष त्र ज्ञ श्र प्र क्र द्य द्ध न्त)
 */
const CONJUNCT_WORDS: string[] = [
  'क्षेत्र', 'पत्रिका', 'विज्ञान', 'श्रमिक', 'प्रगति', 'क्रमश', 'विद्वान', 'सिद्धांत', 'उत्कृष्ट', 'दृष्टि',
  'लक्ष्य', 'मित्रता', 'ज्ञानी', 'परिश्रम', 'प्रयास', 'प्रक्रिया', 'व्यक्ति', 'स्वागत', 'अध्यक्ष', 'प्रमुख',
  'शिक्षक', 'राष्ट्र', 'सत्र', 'अज्ञात', 'श्रेणी', 'प्रकाश', 'सक्रिय', 'उद्देश्य', 'श्रद्धा', 'अभिव्यक्ति',
  'निश्चय', 'स्वास्थ्य', 'प्रतिज्ञा', 'उत्तराधिकार', 'शृंखला', 'प्रतीक्षा', 'यथार्थ', 'कर्तव्यनिष्ठ', 'अध्ययन', 'प्रोत्साहन',
];

const HINDI_PUNCTUATION = ['।', ',', '-', '।', ',', '?', '।'];
const HINDI_NUMBERS = [
  '1947', '1950', '2024', '2025', '2026', '100', '35', '40', '95', '15',
  '50', '75', '250', '18', '10', '20', '30', '60', '120', '24',
];

function adaptHindiPassage(passage: string, includePunctuation: boolean): string {
  if (includePunctuation) return passage;
  return passage.replace(/[।,\-?]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Generates a fresh, non-repeating Mangal Unicode Hindi passage honoring user toggles.
 * Circulates through all 100 unique passages per difficulty via a persistent shuffle bag.
 */
export function generateHindiTestText(
  difficulty: Difficulty,
  targetWords: number,
  options: HindiTestContentOptions,
  previousText?: string
): string {
  const useNaturalPassage = options.includeMatras && !options.includeNumbers;

  if (useNaturalPassage) {
    const pool = HINDI_PASSAGES[difficulty];
    const prevOpening = previousText?.slice(0, 40) || '';
    const chunks: string[] = [];
    let totalWords = 0;
    let lastRaw = '';

    while (totalWords < targetWords) {
      const nextRaw = drawFromPersistentDeck(
        HINDI_PASSAGE_DECK_KEY,
        difficulty,
        pool,
        chunks.length === 0 ? previousText?.split('।')[0] : lastRaw
      );
      lastRaw = nextRaw;
      const adapted = adaptHindiPassage(nextRaw, options.includePunctuation);
      if (!adapted) break;
      if (chunks.length === 0 && prevOpening && adapted.slice(0, 40) === prevOpening) {
        continue;
      }
      chunks.push(adapted);
      totalWords += adapted.split(/\s+/).length;
    }

    let combined = chunks.join(' ');
    if (options.includeConjuncts && difficulty !== 'pro') {
      const extras = shuffleItems(CONJUNCT_WORDS).slice(0, 14).join(' ');
      combined = options.includePunctuation ? `${combined} ${extras}।` : `${combined} ${extras}`;
    }
    return combined;
  }

  let wordPool: string[];
  if (!options.includeMatras) {
    wordPool = [...SIMPLE_WORDS];
  } else if (difficulty === 'beginner') {
    wordPool = [...SIMPLE_WORDS, ...INTERMEDIATE_WORDS.slice(0, 35)];
  } else if (difficulty === 'intermediate') {
    wordPool = [...INTERMEDIATE_WORDS, ...SIMPLE_WORDS.slice(0, 25)];
  } else {
    wordPool = [...PRO_WORDS, ...INTERMEDIATE_WORDS.slice(0, 45)];
  }

  if (options.includeConjuncts) {
    wordPool.push(...CONJUNCT_WORDS);
  }

  const out: string[] = [];
  let prevWord = previousText?.split(' ')[0] || '';

  for (let i = 0; i < targetWords; i++) {
    if (options.includeNumbers && i > 0 && i % 9 === 0) {
      out.push(HINDI_NUMBERS[Math.floor(Math.random() * HINDI_NUMBERS.length)]);
      continue;
    }

    let word = drawFromPersistentDeck(HINDI_WORD_DECK_KEY, difficulty, wordPool, prevWord);
    prevWord = word;

    if (options.includePunctuation && i > 3 && i % 8 === 0) {
      const punc = HINDI_PUNCTUATION[Math.floor(Math.random() * HINDI_PUNCTUATION.length)];
      word = punc === '।' || punc === '?' || punc === ',' ? `${word}${punc}` : word;
      if (punc === '-') {
        out.push(word);
        out.push('-');
        continue;
      }
    }

    out.push(word);
  }

  const finalStr = out.join(' ');
  return options.includePunctuation && !finalStr.endsWith('।') && !finalStr.endsWith('?')
    ? `${finalStr}।`
    : finalStr;
}

/**
 * Official BIS IS 13194 Hindi Inscript (Mangal Unicode) Key Mapping
 */
export const INSCRIPT_KEYMAP: Record<string, string> = {
  // Unshifted vowels / matras / consonants
  '`': '़',
  '-': '-',
  '=': 'ृ',
  q: 'ौ',
  w: 'ै',
  e: 'ा',
  r: 'ी',
  t: 'ू',
  y: 'ब',
  u: 'ह',
  i: 'ग',
  o: 'द',
  p: 'ज',
  '[': 'ड',
  ']': '़',
  '\\': 'ॉ',
  a: 'ो',
  s: 'े',
  d: '्',
  f: 'ि',
  g: 'ु',
  h: 'प',
  j: 'र',
  k: 'क',
  l: 'त',
  ';': 'च',
  "'": 'ट',
  z: 'े',
  x: 'ं',
  c: 'म',
  v: 'न',
  b: 'व',
  n: 'ल',
  m: 'स',
  ',': ',',
  '.': '.',
  '/': 'य',

  // Shifted vowels / aspirated consonants / conjuncts
  '~': 'ऑ',
  '!': 'ऍ',
  '@': 'ॅ',
  '#': '्',
  '$': 'र्',
  '%': 'ज्ञ',
  '^': 'त्र',
  '&': 'क्ष',
  '*': 'श्र',
  '_': 'ः',
  '+': 'ऋ',
  Q: 'औ',
  W: 'ऐ',
  E: 'आ',
  R: 'ई',
  T: 'ऊ',
  Y: 'भ',
  U: 'ङ',
  I: 'घ',
  O: 'ध',
  P: 'झ',
  '{': 'ढ',
  '}': 'ञ',
  '|': 'ऑ',
  A: 'ओ',
  S: 'ए',
  D: 'अ',
  F: 'इ',
  G: 'उ',
  H: 'फ',
  J: 'ऱ',
  K: 'ख',
  L: 'थ',
  ':': 'छ',
  '"': 'ठ',
  X: 'ँ',
  C: 'ण',
  V: 'ऩ',
  B: 'ऴ',
  N: 'ळ',
  M: 'श',
  '<': 'ष',
  '>': '।',
  '?': 'य़',
};

/**
 * Standard Remington (Gail) Hindi Mangal Unicode Key Mapping
 */
export const REMINGTON_KEYMAP: Record<string, string> = {
  d: 'क',
  k: 'ा',
  r: 'त',
  g: 'ह',
  j: 'र',
  l: 'स',
  v: 'अ',
  c: 'ब',
  x: 'ग',
  z: '्र',
  e: 'म',
  t: 'ज',
  y: 'ल',
  u: 'न',
  i: 'प',
  o: 'व',
  p: 'च',
  h: 'ी',
  f: 'ि',
  q: 'ु',
  w: 'ू',
  s: 'े',
  a: 'ं',
  n: 'द',
  b: 'इ',
  m: 'उ',
  ';': 'य',
  "'": 'श',
  ',': 'ए',
  '.': 'ण',
  '/': 'ध',
  '[': 'ख',
  ']': ',',
  '`': '़',
  '-': '-',
  '=': 'ृ',

  // Shifted keys
  D: 'क्',
  K: 'ज्ञ',
  R: 'त्',
  G: 'ळ',
  J: 'श्र',
  L: 'स्',
  V: 'ट',
  C: 'ब्',
  X: 'ग्',
  Z: 'र्',
  E: 'म्',
  T: 'ज्',
  Y: 'ल्',
  U: 'न्',
  I: 'प्',
  O: 'व्',
  P: 'च्',
  H: 'भ',
  F: 'थ्',
  Q: 'फ',
  W: 'ँ',
  S: 'ै',
  A: '।',
  N: 'छ',
  B: 'ठ',
  M: 'ड',
  ':': 'रू',
  '"': 'ष्',
  '<': 'ढ',
  '>': 'झ',
  '?': 'घ्',
  '{': 'क्ष्',
  '}': 'द्व',
  '_': 'ः',
  '+': '्',
  '~': 'ओ',
};

const REVERSE_INSCRIPT: Record<string, string> = {};
for (const [k, v] of Object.entries(INSCRIPT_KEYMAP)) {
  if (!REVERSE_INSCRIPT[v]) REVERSE_INSCRIPT[v] = k;
}

const REVERSE_REMINGTON: Record<string, string> = {};
for (const [k, v] of Object.entries(REMINGTON_KEYMAP)) {
  if (!REVERSE_REMINGTON[v]) REVERSE_REMINGTON[v] = k;
}

/**
 * Returns the English keystroke (e.g. "k" or "Shift+K") needed to type a Devanagari character
 * in the selected Mangal layout.
 */
export function getKeyHintForChar(
  char: string,
  layout: HindiKeyboardLayout
): string | null {
  if (layout === 'system') return null;
  if (char === ' ') return 'Space';
  const map = layout === 'inscript' ? REVERSE_INSCRIPT : REVERSE_REMINGTON;
  const key = map[char];
  if (!key) return null;
  const isShiftedLetter = /^[A-Z]$/.test(key);
  const shiftedPunct = new Set(['~', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', '+', '{', '}', '|', ':', '"', '<', '>', '?']);
  if (isShiftedLetter || shiftedPunct.has(key)) {
    return `Shift + ${key}`;
  }
  return key;
}

export function mapKeyToHindiChar(
  key: string,
  layout: HindiKeyboardLayout
): string | null {
  if (layout === 'system') return null;
  const map = layout === 'inscript' ? INSCRIPT_KEYMAP : REMINGTON_KEYMAP;
  return map[key] ?? null;
}

/**
 * Visual keyboard rows for the optional compact Mangal Key Guide
 */
export const KEY_GUIDE_ROWS: { normal: string; shift: string }[][] = [
  [
    { normal: 'q', shift: 'Q' },
    { normal: 'w', shift: 'W' },
    { normal: 'e', shift: 'E' },
    { normal: 'r', shift: 'R' },
    { normal: 't', shift: 'T' },
    { normal: 'y', shift: 'Y' },
    { normal: 'u', shift: 'U' },
    { normal: 'i', shift: 'I' },
    { normal: 'o', shift: 'O' },
    { normal: 'p', shift: 'P' },
    { normal: '[', shift: '{' },
    { normal: ']', shift: '}' },
  ],
  [
    { normal: 'a', shift: 'A' },
    { normal: 's', shift: 'S' },
    { normal: 'd', shift: 'D' },
    { normal: 'f', shift: 'F' },
    { normal: 'g', shift: 'G' },
    { normal: 'h', shift: 'H' },
    { normal: 'j', shift: 'J' },
    { normal: 'k', shift: 'K' },
    { normal: 'l', shift: 'L' },
    { normal: ';', shift: ':' },
    { normal: "'", shift: '"' },
  ],
  [
    { normal: 'z', shift: 'Z' },
    { normal: 'x', shift: 'X' },
    { normal: 'c', shift: 'C' },
    { normal: 'v', shift: 'V' },
    { normal: 'b', shift: 'B' },
    { normal: 'n', shift: 'N' },
    { normal: 'm', shift: 'M' },
    { normal: ',', shift: '<' },
    { normal: '.', shift: '>' },
    { normal: '/', shift: '?' },
  ],
];

/**
 * Counts Unicode grapheme-safe lengths & matching words/characters for accurate Mangal scoring.
 */
export function computeHindiMetrics(
  typedStr: string,
  targetStr: string,
  elapsedSec: number,
  keystrokes: number,
  errors: number
) {
  const mins = Math.max(elapsedSec / 60, 1 / 60);
  const typedWords = typedStr.split(' ');
  const targetWords = targetStr.split(' ');

  let correctChars = 0;
  let correctWords = 0;

  for (let w = 0; w < typedWords.length; w++) {
    const tw = typedWords[w];
    const ew = targetWords[w] ?? '';
    if (tw.length === 0) continue;

    if (w < typedWords.length - 1) {
      // Completed word
      if (tw === ew) {
        correctChars += ew.length + 1; // word + space
        correctWords += 1;
      }
    } else {
      // Currently active word: count matching prefix code points
      let match = 0;
      const limit = Math.min(tw.length, ew.length);
      for (let i = 0; i < limit; i++) {
        if (tw[i] === ew[i]) match += 1;
        else break;
      }
      correctChars += match;
      if (tw === ew) correctWords += 1;
    }
  }

  const netWpm = Math.max(0, Math.round(correctChars / 5 / mins));
  const rawWpm = Math.max(netWpm, Math.round(keystrokes / 5 / mins));
  const accuracy =
    keystrokes > 0
      ? Math.max(0, Math.min(100, Math.round(((keystrokes - errors) / keystrokes) * 100)))
      : 100;

  return { netWpm, rawWpm, accuracy, correctChars, correctWords };
}
