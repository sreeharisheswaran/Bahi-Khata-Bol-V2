/**
 * Rule-based parser for spoken kirana-ledger commands.
 * Understands Hindi / Punjabi / Marathi (Devanagari, Gurmukhi or Roman "Hinglish")
 * with English code-switching. Pure functions: no network, no API keys.
 *
 *   "Sharma ji ke 340 likh, Diwali tak"  -> { intent:'add', name:'Sharma ji', amount:340, due:{iso:'2027-10-29'} }
 *   "Sharma ji ko yaad dila de"          -> { intent:'remind', name:'Sharma ji' }
 *   "aaj kitna baaki hai"                -> { intent:'summary' }
 */

const N = s => String(s).normalize('NFC');
const set = a => new Set(a.map(N));
// kw(['likh*','mila']): entries ending in * match by prefix, others exactly
const kw = list => {
  const ex = new Set(), pre = [];
  for (const w of list.map(N)) { if (w.endsWith('*')) pre.push(w.slice(0, -1)); else ex.add(w); }
  return t => ex.has(t) || pre.some(p => t.startsWith(p));
};

// ---------- dates (all math is on IST calendar days, stored as UTC midnight) ----------
const istToday = (ms = Date.now()) => {
  const d = new Date(ms + 19800000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
const addMonths = (d, n) => {
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0));
  last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
  return last;
};

// Festival dates are approximate and must be refreshed yearly (or swapped for a panchang API).
const FEST_DATES = { diwali: ['2026-11-08', '2027-10-29'], holi: ['2027-03-22'], rakhi: ['2027-08-17'], pongal: ['2027-01-14'], puthandu: ['2027-04-14'] };
const FEST_WORDS = {
  diwali: set(['diwali', 'divali', 'deepavali', 'दिवाली', 'दीवाली', 'दीपावली', 'दिवाळी', 'ਦੀਵਾਲੀ', 'ਦਿਵਾਲੀ']),
  holi: set(['holi', 'होली', 'होळी', 'ਹੋਲੀ']),
  rakhi: set(['rakhi', 'rakshabandhan', 'राखी', 'रक्षाबंधन', 'ਰੱਖੜੀ']),
};

FEST_WORDS.pongal = set([]); FEST_WORDS.puthandu = set([]);
// Tamil festival words arrive with endings attached ("தீபாவளிக்கு", "pongalukku"), so they match by stem.
const FEST_STEMS = { diwali: ['தீபாவளி', 'deepavali'], pongal: ['பொங்கல்', 'pongal'], puthandu: ['புத்தாண்டு', 'puthandu'] };
const isFest = (f, t) => FEST_WORDS[f].has(t) || (FEST_STEMS[f] || []).some(x => t.startsWith(N(x)));
const anyFest = t => Object.keys(FEST_WORDS).some(f => isFest(f, t));

// ---------- number words ----------
const ROMAN = ('ek do teen char paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees ' +
  'ikkis baais teis chaubis pachchis chhabbis sattais atthais untis tis iktis battis taintis chauntis paintis chhattis saintis adtis untalis chalis ' +
  'iktalis bayalis taintalis chauvalis paintalis chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath saath ' +
  'iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athattar unnasi assi ' +
  'ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe ikyanve banve tiranve chauranve panchanve chhiyanve sattanve atthanve ninyanve').split(' ');
const DEVA = ('एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस ' +
  'इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस ' +
  'इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ ' +
  'इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी ' +
  'इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' ');
const NUMWORDS = new Map();
ROMAN.forEach((w, i) => NUMWORDS.set(N(w), i + 1));
DEVA.forEach((w, i) => NUMWORDS.set(N(w), i + 1));
for (const [w, v] of Object.entries({
  one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,
  ik:1,ikk:1,don:2,tinn:3,panj:5,satt:7,atth:8,veeh:20,pannas:50,
  twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,
  panch: 5, paach: 5, chaar: 4, tin: 3, chhah: 6, chah: 6, aat: 8, nao: 9, dus: 10, bis: 20, pachis: 25, pachees: 25, tees: 30, chalees: 40, pachaas: 50, pandra: 15,
  'पाँच': 5, 'छः': 6, 'छे': 6, 'पन्द्रह': 15, 'अठाईस': 28, 'तेंतीस': 33, 'पैतीस': 35, 'पचीस': 25,
  'दोन': 2, 'पाच': 5, 'सहा': 6, 'नऊ': 9, 'दहा': 10, 'वीस': 20, 'चाळीस': 40, 'पन्नास': 50, 'ऐंशी': 80, 'नव्वद': 90,
  'ਇੱਕ': 1, 'ਦੋ': 2, 'ਤਿੰਨ': 3, 'ਚਾਰ': 4, 'ਪੰਜ': 5, 'ਛੇ': 6, 'ਸੱਤ': 7, 'ਅੱਠ': 8, 'ਨੌਂ': 9, 'ਦਸ': 10, 'ਵੀਹ': 20, 'ਤੀਹ': 30, 'ਚਾਲੀ': 40, 'ਪੰਜਾਹ': 50, 'ਸੱਠ': 60, 'ਸੱਤਰ': 70, 'ਅੱਸੀ': 80, 'ਨੱਬੇ': 90,
})) NUMWORDS.set(N(w), v);
const SAU = set(['sau', 'सौ', 'ਸੌ', 'शंभर', 'shambhar','hundred']);
const THOUSAND = set(['hazaar', 'hazar', 'hajar', 'हज़ार', 'हजार', 'ਹਜ਼ਾਰ', 'ਹਜਾਰ','thousand']);
const LAKH = set(['lakh', 'lac', 'लाख', 'ਲੱਖ']);
const FRAC = new Map([['dhai', 2.5], ['ढाई', 2.5], ['ਢਾਈ', 2.5], ['derh', 1.5], ['डेढ़', 1.5], ['डेढ', 1.5], ['ਡੇਢ', 1.5], ['sawa', 1.25], ['सवा', 1.25], ['ਸਵਾ', 1.25]].map(([k, v]) => [N(k), v]));
const HALF = set(['saade', 'sade', 'साढ़े', 'साढे', 'ਸਾਢੇ']); // "saade teen sau" = 350
const LONE_SKIP = set(['do', 'दो', 'ਦੋ', 'ek', 'एक', 'ਇੱਕ', 'दोन', 'ஒரு', 'oru']); // "likh do" means "write", not 2

// Tamil number words (script and Tanglish). 200-900 and the "-ty + unit" forms get their own kinds so
// "munnooru naarpadhu" / "முன்னூற்று நாற்பது" = 340. Standalone 100 ("நூறு") is a multiplier, so "இரண்டு நூறு" = 200.
const wordMap = o => new Map(Object.entries(o).map(([k, v]) => [N(k), v]));
const TA_N = wordMap({
  'ஒன்று': 1, 'ஒன்னு': 1, 'ஒரு': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'மூணு': 3, 'நான்கு': 4, 'நாலு': 4, 'ஐந்து': 5, 'அஞ்சு': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'ஒம்பது': 9, 'பத்து': 10,
  'பதினொன்று': 11, 'பன்னிரண்டு': 12, 'பதிமூன்று': 13, 'பதினான்கு': 14, 'பதினைந்து': 15, 'பதினாறு': 16, 'பதினேழு': 17, 'பதினெட்டு': 18, 'பத்தொன்பது': 19,
  'இருபது': 20, 'இருவது': 20, 'முப்பது': 30, 'நாற்பது': 40, 'நாப்பது': 40, 'ஐம்பது': 50, 'அம்பது': 50, 'அறுபது': 60, 'அறுவது': 60, 'எழுபது': 70, 'எழுவது': 70, 'எண்பது': 80, 'எம்பது': 80, 'தொண்ணூறு': 90,
  'இரண்டாயிரம்': 2000, 'மூவாயிரம்': 3000, 'நான்காயிரம்': 4000, 'ஐயாயிரம்': 5000, 'பத்தாயிரம்': 10000,
  onnu: 1, oru: 1, rendu: 2, irandu: 2, moonu: 3, moondru: 3, naalu: 4, naangu: 4, anju: 5, ainthu: 5, aaru: 6, ezhu: 7, ettu: 8, onbadhu: 9, onbathu: 9, pathu: 10, paththu: 10,
  irupadhu: 20, irubadhu: 20, irupathu: 20, muppadhu: 30, muppathu: 30, naarpadhu: 40, naalpadhu: 40, naarpathu: 40, ambadhu: 50, aimbadhu: 50, ambathu: 50,
  arubadhu: 60, arubathu: 60, ezhubadhu: 70, embadhu: 80, thonnooru: 90,
});
for (const [w, v] of TA_N) NUMWORDS.set(w, v);
const DIRECT_HUNDREDS = wordMap({
  'दोनशे':200,'तीनशे':300,'चारशे':400,'पाचशे':500,'सहाशे':600,'सातशे':700,'आठशे':800,'नऊशे':900,
  'இருநூறு': 200, 'இருநூற்று': 200, 'இருநூத்தி': 200, 'முன்னூறு': 300, 'முன்னூற்று': 300, 'முன்னூத்தி': 300, 'முந்நூறு': 300, 'முந்நூற்று': 300, 'நானூறு': 400, 'நானூற்று': 400, 'நானூத்தி': 400,
  'ஐநூறு': 500, 'ஐந்நூறு': 500, 'ஐநூற்று': 500, 'ஐநூத்தி': 500, 'அறுநூறு': 600, 'அறுநூற்று': 600, 'அறுநூத்தி': 600, 'எழுநூறு': 700, 'எழுநூற்று': 700, 'எழுநூத்தி': 700,
  'எண்ணூறு': 800, 'எண்ணூற்று': 800, 'எண்ணூத்தி': 800, 'தொள்ளாயிரம்': 900, 'தொள்ளாயிரத்து': 900,
  irunooru: 200, munnooru: 300, naanooru: 400, ainooru: 500, ainnooru: 500, arunooru: 600, ezhunooru: 700, ennooru: 800, thollayiram: 900,
});
const TAMIL_TN = wordMap({ 'இருபத்து': 20, 'முப்பத்து': 30, 'நாற்பத்து': 40, 'ஐம்பத்து': 50, 'அறுபத்து': 60, 'எழுபத்து': 70, 'எண்பத்து': 80, 'தொண்ணூற்று': 90 });
for (const w of ['நூறு', 'நூற்று', 'நூத்தி', 'nooru', 'noothi']) SAU.add(N(w));
for (const w of ['ஆயிரம்', 'ஆயிரத்து', 'aayiram', 'ayiram']) THOUSAND.add(N(w));
for (const w of ['இலட்சம்', 'லட்சம்', 'இலட்சத்து', 'laksham', 'latcham']) LAKH.add(N(w));

function numValue(t) {
  if (!t) return null;
  if (/^\d+(?:\.\d{1,2})?$/.test(t)) return { k: 'n', v: +t };
  if (NUMWORDS.has(t)) return { k: 'n', v: NUMWORDS.get(t) };
  if (SAU.has(t)) return { k: 'sau' };
  if (THOUSAND.has(t)) return { k: 'th' };
  if (LAKH.has(t)) return { k: 'lk' };
  if (FRAC.has(t)) return { k: 'f', v: FRAC.get(t) };
  if (HALF.has(t)) return { k: 'half' };
  if (DIRECT_HUNDREDS.has(t)) return { k: 'h', v: DIRECT_HUNDREDS.get(t) };
  if (TAMIL_TN.has(t)) return { k: 'tn', v: TAMIL_TN.get(t) };
  return null;
}

/** Finds every number in a token list: digits or words ("teen sau chalis", "dhai sau", "do hazaar paanch sau"). */
function scanNumbers(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    if (!numValue(tokens[i])) { i++; continue; }
    const start = i;
    let total = 0, cur = 0, prev = null, t;
    while (i < tokens.length && (t = numValue(tokens[i]))) {
      if (t.k === 'n' || t.k === 'f') {
        if ((prev === 'n' || prev === 'f') && !(/^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(tokens[i-1]) && t.v < 10 && /^[a-z]+$/.test(tokens[i]))) break;
        cur += t.v;
      }
      else if (t.k === 'h' || t.k === 'tn') { if (prev === 'h' && t.k === 'h') break; cur += t.v; }
      else if (t.k === 'half') { if (prev) break; cur += 0.5; }
      else if (t.k === 'sau') cur = (cur || 1) * 100;
      else if (t.k === 'th') { total += (cur || 1) * 1000; cur = 0; }
      else { total += (cur || 1) * 100000; cur = 0; }
      prev = t.k; i++;
    }
    const lone = i - start === 1 && LONE_SKIP.has(tokens[start]) && start > 0 && isWriteVerb(tokens[start - 1]);
    if (i > start && !lone) out.push({ value: total + cur, start, end: i });
    if (i === start) i++;
  }
  return out;
}

// ---------- vocabulary ----------
const HONORIFICS = set(['ji', 'जी', 'ਜੀ', 'bhai', 'भाई', 'bhaiya', 'भैया', 'sahab', 'साहब', 'saheb', 'साहेब', 'paaji', 'paji', 'पाजी', 'ਪਾਜੀ', 'kaka', 'काका',
  'tai', 'ताई', 'didi', 'दीदी', 'aunty', 'आंटी', 'uncle', 'अंकल', 'mama', 'मामा', 'chacha', 'चाचा', 'seth', 'सेठ', 'bhau', 'भाऊ', 'dada', 'दादा', 'amma', 'अम्मा']);
const FILLERS = set(['aaj', 'ajj', 'aj', 'आज', 'ਅੱਜ', 'abhi', 'अभी', 'arre', 'are', 'अरे', 'suno', 'sun', 'सुनो', 'सुन', 'ਸੁਣ', 'please', 'plz', 'hello', 'haan', 'हाँ', 'हां', 'ਹਾਂ', 'bahi', 'khata', 'बही', 'खाता']);
const PARTICLES = set(['ke', 'ka', 'ki', 'ko', 'ne', 'se', 'da', 'di', 'nu', 'cha', 'chi', 'che', 'yancha', 'yanchi', 'yanche', 'yanna', 'kadun', 'kadoon',
  'के', 'का', 'की', 'को', 'ने', 'से', 'नू', 'चा', 'ची', 'चे', 'यांचा', 'यांची', 'यांचे', 'यांना', 'कडून', 'ਦੇ', 'ਦਾ', 'ਦੀ', 'ਨੂੰ', 'ਨੇ', 'ਤੋਂ']);
const PAY_PARTICLES = set(['ne', 'ने', 'ਨੇ', 'se', 'से', 'ਤੋਂ', 'kadun', 'kadoon', 'कडून']);

const isWriteHi = kw(['likh*', 'लिख*', 'ਲਿਖ*', 'liha*', 'लिह*', 'lihi', 'लिही', 'daal*', 'डाल*', 'chadha*', 'चढ़ा*', 'चढा*', 'jod*', 'जोड़*', 'जोड*', 'add']);
const isWriteNounHi = kw(['udhaar', 'udhar', 'उधार', 'उधारी', 'ਉਧਾਰ', 'credit']);
const isPayStrongHi = kw(['jama', 'जमा', 'ਜਮ੍ਹਾ', 'mila', 'मिला', 'mile', 'मिले', 'wapas*', 'वापस*', 'ਵਾਪਸ*', 'chukta*', 'चुकता*', 'paid', 'received', 'aaye', 'आए', 'aaya', 'आया', 'ਆਏ', 'aale', 'आले', 'bhar*', 'भर*']);
const isPayWeak = kw(['diye', 'दिए', 'दिये', 'diya', 'दिया', 'ditte', 'ਦਿੱਤੇ', 'ਦਿੱਤਾ', 'dile', 'दिले']);
const isUndoHi = kw(['undo', 'galat*', 'गलत*', 'ਗਲਤ*', 'ਗ਼ਲਤ*', 'hata*', 'हटा*', 'ਹਟਾ*', 'cancel', 'radd*', 'रद्द*', 'delete', 'kadh*', 'काढ*', 'चूक', 'ulta', 'उल्टा']);
const isRemindHi = kw(['yaad*', 'याद*', 'ਯਾਦ*', 'remind*', 'tagad*', 'तगाद*', 'aathvan*', 'आठवण*', 'message', 'msg', 'whatsapp', 'bhej*', 'भेज*', 'ਭੇਜ*', 'pathav*', 'पाठव*']);
const isQueryHi = kw(['kitna', 'kitne', 'kitni', 'कितना', 'कितने', 'कितनी', 'ਕਿੰਨਾ', 'ਕਿੰਨੇ', 'kinna', 'kinne', 'kiti', 'किती', 'total', 'kul', 'कुल', 'ਕੁੱਲ', 'ekun', 'एकूण',
  'bata*', 'बता*', 'ਦੱਸ*', 'sang*', 'सांग*', 'dikha*', 'दिखा*', 'balance', 'hisab', 'हिसाब', 'ਹਿਸਾਬ', 'baaki', 'baki', 'बाकी', 'ਬਾਕੀ']);
const isSettleHi = kw(['pura', 'poora', 'पूरा', 'पुरा', 'sara', 'saara', 'सारा', 'ਪੂਰਾ', 'ਸਾਰਾ', 'full', 'sagle', 'सगळे', 'सर्व']);

const TAK = set(['tak', 'तक', 'ਤੱਕ', 'ਤਕ', 'paryant', 'पर्यंत']);
const TOMORROW = set(['kal', 'कल', 'ਕੱਲ੍ਹ', 'ਕੱਲ', 'udya', 'उद्या']);
const DAY_AFTER = set(['parso', 'parson', 'परसों', 'परसो', 'ਪਰਸੋਂ', 'parva', 'परवा']);
const NEXT = set(['agle', 'agla', 'अगले', 'अगला', 'ਅਗਲੇ', 'ਅਗਲਾ', 'next', 'pudhil', 'पुढील', 'पुढच्या']);
const U_DAY = set(['din', 'दिन', 'ਦਿਨ', 'divas', 'दिवस', 'dino', 'दिनों','day','days']);
const U_WEEK = set(['hafte', 'hafta', 'हफ्ते', 'हफ़्ते', 'हफ्ता', 'ਹਫ਼ਤੇ', 'ਹਫ਼ਤਾ', 'ਹਫਤੇ', 'aathvade', 'आठवडे', 'आठवडा', 'week']);
const U_MONTH = set(['mahine', 'mahina', 'महीने', 'महीना', 'ਮਹੀਨੇ', 'ਮਹੀਨਾ', 'महिन्यात', 'महिना', 'month']);
const U_DATE = set(['tarikh', 'tareekh', 'तारीख', 'तारीख़', 'ਤਰੀਕ', 'ਤਾਰੀਖ਼', 'तारखेला']);
const M_END = set(['end', 'aakhir', 'akhir', 'आखिर', 'ਅੰਤ', 'shevat', 'शेवट']);

// ---------- Tamil vocabulary (script and Tanglish) ----------
const addAll = (target, words) => { for (const w of words) target.add(N(w)); };
addAll(PARTICLES,['नावावर','यांच्या']);
addAll(U_WEEK,['weeks']); addAll(U_MONTH,['months']); addAll(TAK,['by']);
addAll(HONORIFICS, ['அண்ணா', 'அண்ணன்', 'அண்ணே', 'அக்கா', 'தம்பி', 'தங்கச்சி', 'ஐயா', 'அம்மா', 'சார்', 'மேடம்', 'அத்தை', 'மாமி', 'சித்தப்பா', 'தாத்தா', 'பாட்டி',
  'anna', 'annan', 'akka', 'thambi', 'thangachi', 'ayya', 'sir', 'madam', 'athai', 'maami', 'thatha', 'paati']);
addAll(FILLERS, ['இன்று', 'இன்னைக்கு', 'இன்னிக்கு', 'இப்போ', 'இப்ப', 'சரி', 'innaikku', 'innikku', 'indru', 'inru', 'ippo', 'sari']);
addAll(PARTICLES, ['க்கு', 'இடம்', 'ஓட', 'இன்', 'கிட்ட', 'கிட்டே', 'உடைய', 'kku', 'idam', 'oda', 'kitta', 'kitte']);
addAll(TAK, ['வரை', 'வரைக்கும்', 'varai', 'varaikkum']);
addAll(U_DAY, ['நாள்', 'நாளில்', 'நாட்களில்', 'நாட்கள்', 'நாள்ல', 'நாளுக்குள்', 'naal', 'naalil', 'naatkalil']);
addAll(U_WEEK, ['வாரம்', 'வாரத்தில்', 'வாரத்துல', 'வாரங்களில்', 'வாரத்துக்குள்', 'vaaram', 'vaarathil']);
addAll(U_MONTH, ['மாதம்', 'மாத', 'மாதத்தில்', 'மாசம்', 'மாசத்துல', 'மாதங்களில்', 'maatham', 'maasam', 'maasathula']);
addAll(U_DATE, ['தேதி', 'தேதிக்குள்', 'தேதியில்', 'thethi', 'thedhi']);
addAll(NEXT, ['அடுத்த', 'adutha']);
addAll(M_END, ['கடைசி', 'kadaisi']);
addAll(DAY_AFTER, ['மறுநாள்', 'நாளன்னைக்கு', 'marunaal']);
const TOMORROW_TA = set(['நாளை', 'நாளைக்கு', 'நாளைக்குள்', 'naalai', 'naalaikku','tomorrow']); // unlike Hindi "kal", never means yesterday
const DUE_WORDS = new Set([...TAK, ...TOMORROW, ...TOMORROW_TA, ...DAY_AFTER, ...NEXT, ...U_DAY, ...U_WEEK, ...U_MONTH, ...U_DATE, ...M_END]);

// Verb person decides direction: கொடுத்தேன் "I gave" = udhaar; கொடுத்தார் "he/she gave" = payment.
const isWriteTa = kw(['எழுத*', 'போடு*', 'சேர்*', 'கொடு', 'குடு', 'கொடுத்தேன்', 'குடுத்தேன்', 'ezhut*', 'eluth*', 'ezhud*', 'podu*', 'poodu*', 'kodu', 'kudu', 'koduthen', 'kuduthen']);
const isWriteNounTa = kw(['கடன்', 'kadan']);
const isPayTa = kw(['கட்டி*', 'வந்தது', 'வந்துச்சு', 'வந்துச்சி', 'வந்திருக்கு', 'வாங்கினேன்', 'வாங்கிட்டேன்', 'வாங்கிக்கிட்டேன்', 'திருப்பி*', 'செலுத்தி*', 'வரவு', 'ஜமா', 'கொடுத்தா*', 'குடுத்தா*',
  'kattin*', 'kattit*', 'vandhuchu', 'vanthuchu', 'vandhadhu', 'vanthathu', 'vaanginen', 'vanginen', 'thirumbi*', 'seluth*', 'varavu', 'koduthaa*', 'kuduthaa*']);
const isRemindTa = kw(['நினைவூட்ட*', 'நினைவு*', 'ஞாபக*', 'ரிமைண்ட*', 'அனுப்*', 'மெசேஜ்', 'வாட்ஸ்அப்', 'வாட்சப்', 'ninaivoot*', 'ninaivu*', 'gnabag*', 'nyabag*', 'gnapag*', 'anupp*']);
const isUndoTa = kw(['தப்ப*', 'தவறு', 'அழி*', 'நீக்கு*', 'ரத்து', 'கேன்சல்', 'thapp*', 'thavaru', 'azhi*', 'neekku*', 'raththu']);
const isQueryTa = kw(['எவ்வளவு', 'எவ்ளோ', 'எவ்வளோ', 'எத்தனை', 'மொத்தம்', 'பாக்கி*', 'சொல்*', 'காட்டு*', 'கணக்*', 'பேலன்ஸ்', 'evvalavu', 'evlo', 'evalo', 'evvalo', 'eththanai', 'mottham', 'motham', 'baaki', 'baki', 'bakki', 'sollu*', 'kaattu*', 'kanakk*']);
const isSettleTa = kw(['முழு*', 'மொத்தமா', 'எல்லாத்தையும்', 'எல்லாம்', 'muzhu*', 'ellam', 'ellaathayum']);
const either = (...fns) => t => fns.some(f => f(t));
const isWriteVerb = either(isWriteHi, isWriteTa);
const isWriteNoun = either(isWriteNounHi, isWriteNounTa);
const isWrite = either(isWriteVerb, isWriteNoun);
const isPayStrong = either(isPayStrongHi, isPayTa, kw(['payment','repaid','collected','मिळाले','मिळाली','ਮਿਲੇ','ਮਿਲਿਆ']));
const isUndo = either(isUndoHi, isUndoTa);
const isRemind = either(isRemindHi, isRemindTa);
const isQuery = either(isQueryHi, isQueryTa);
const isSettle = either(isSettleHi, isSettleTa);

// Tamil attaches case endings to the name ("ரவிக்கு" = to Ravi, "ரவியோட" = Ravi's). Split them off so the
// rest of the parser can treat the ending like Hindi "ko" / "ka". Accusative -ை is skipped on purpose: it would eat names like கவிதை.
const TAMIL = /\p{Script=Tamil}/u;
const TA_RULES = [
  [/^(.+?)(?:யிடமிருந்து|விடமிருந்து|ிடமிருந்து)$/u, 'இடம்'],
  [/^(.+?)(?:யிடம்|விடம்|ிடம்)$/u, 'இடம்'],
  [/^(.+?)(?:யோட|வோட|ோட)$/u, 'ஓட'],
  [/^(.+?)(?:யின்|வின்|ின்)$/u, 'இன்'],
  [/^(.+?[னலளரமண])ுக்கு$/u, 'க்கு'],   // முருகன் + உக்கு
  [/^(.+?)க்கு$/u, 'க்கு'],
].map(([re, part]) => [new RegExp(N(re.source), 'u'), N(part)]);
function splitTamil(t) {
  for (const [re, part] of TA_RULES) {
    const m = t.match(re);
    if (!m || [...m[1]].length < 2) continue;
    let stem = m[1].replace(/(ா)வு$/u, '$1');           // சர்மாவுக்கு -> சர்மா
    if (/[\u0B95-\u0BB9]$/u.test(stem)) stem += '\u0BCD'; // bare final consonant gets its pulli back: முருகன -> முருகன்
    return [stem, part];
  }
  return null;
}
// Tanglish (Roman Tamil) endings: Ravikku, Muruganukku, Raviyoda, Raviyidam. Only applied when the UI language is Tamil.
function splitRoman(t) {
  for (const [re, part] of [[/^([a-z]{3,}?)(?:yidam|vidam|idam)$/, 'idam'], [/^([a-z]{3,}?)(?:yoda|voda|oda)$/, 'oda'], [/^([a-z]{2,}[nlm])ukku$/, 'kku'], [/^([a-z]{3,}?)kku$/, 'kku']]) {
    const m = t.match(re);
    if (m) return [m[1], part];
  }
  return null;
}

// ---------- text helpers ----------
const DEVA_DIGITS = '०१२३४५६७८९', GURM_DIGITS = '੦੧੨੩੪੫੬੭੮੯', TAMIL_DIGITS = '௦௧௨௩௪௫௬௭௮௯';
function digitText(text) {
  return N(text).toLowerCase()
    .replace(/[०-९]/g, d => DEVA_DIGITS.indexOf(d))
    .replace(/[੦-੯]/g, d => GURM_DIGITS.indexOf(d))
    .replace(/[௦-௯]/g, d => TAMIL_DIGITS.indexOf(d));
}
function unclearMoney(text) {
  const raw=digitText(text);
  const groups=raw.match(/\d+(?:,\d+)+/g) || [];
  return groups.some(s=>!/^\d{1,3}(?:,\d{3})+$/.test(s) && !/^\d{1,2}(?:,\d{2})+,\d{3}$/.test(s)) ||
    /[-−]\s*[₹\d]|\d\.\d{3,}|(?:^|\s|₹)\.\d|\d\s*[%/+]/u.test(raw);
}
function normalize(text) {
  return digitText(text)
    .replace(/(\d),(?=\d{2,3}(\D|$))/g, '$1')
    .replace(/₹|\brs\.?(?=\s|\d|$)|\b(?:rup|roop|rub)[aeiou]\w*|ரூபாய்\S*|ரூபா(?=\s|$)|रुपये|रुपए|रुपया|रुपिया|ਰੁਪਏ/g, ' ')
    .replace(/\.(?!\d)|(?<!\d)\./g, ' ')
    .replace(/[^\p{L}\p{N}\p{M}\s.]/gu, ' ')
    .replace(/(\d)(?=\p{Script=Tamil})/gu, '$1 ')
    .replace(/(\d+) ?ஆம்(?=\s|$)/gu, '$1')
    .replace(/\s+/g, ' ').trim();
}

const displayName = toks => toks.map(t => (/^[a-z]/.test(t) && !HONORIFICS.has(t) ? t[0].toUpperCase() + t.slice(1) : t)).join(' ');

// Consonant skeleton so "Sharma", "Sarma" and "शर्मा" all match the same customer.
const CONS = {};
[...'कखगघङचछजझञटठडढणतथदधनपफबभमयरलळवशषसह'].forEach((c, i) => { CONS[c] = 'kkggnccjjnttddnttddnppbbmyrllvsssh'[i]; });
[...'ਕਖਗਘਙਚਛਜਝਞਟਠਡਢਣਤਥਦਧਨਪਫਬਭਮਯਰਲਵਸਹ'].forEach((c, i) => { CONS[c] = 'kkggnccjjnttddnttddnppbbmyrlvsh'[i]; });
[...'கஙசஞடணதநபமயரலவழளறனஜஷஸஹ'].forEach((c, i) => { CONS[c] = 'k n s n t n t n p m y r l v l l r n j s s h'.split(' ')[i]; });
function skeleton(name) {
  let s = String(name).normalize('NFD').toLowerCase().split(' ').filter(w => !HONORIFICS.has(N(w))).join('');
  s = s.replace(/ch/g, '1').replace(/sh/g, 's').replace(/([kgtdbpj])h/g, '$1').replace(/c/g, 'k')
    .replace(/q/g, 'k').replace(/z/g, 'j').replace(/f/g, 'p').replace(/w/g, 'v').replace(/x/g, 'ks');
  let out = '';
  for (const ch of s) out += ch === '1' ? 'c' : CONS[ch] || (/[a-z]/.test(ch) ? ch : '');
  return out.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
}

// ---------- due dates ----------
function parseDue(tokens, today) {
  const used = new Set();
  const done = (date, label) => ({ date, iso: iso(date), label, used });
  for (const [fest, dates] of Object.entries(FEST_DATES)) {
    const i = tokens.findIndex(t => isFest(fest, t));
    if (i < 0) continue;
    const d = dates.map(s => new Date(s + 'T00:00:00Z')).find(x => x >= today);
    used.add(i);
    return d ? done(d, fest) : { invalid: true, used };
  }
  const hasTak = tokens.some(t => TAK.has(t));
  const now=tokens.findIndex(t=>['today','aaj','आज','ਅੱਜ','இன்று','indru'].includes(t));
  if (now>=0 && hasTak) { used.add(now); return done(today,'today'); }
  const weekdays = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const wd = tokens.findIndex(t => weekdays.includes(t));
  if (wd >= 0) { used.add(wd); const days=(weekdays.indexOf(tokens[wd])-today.getUTCDay()+7)%7; return done(addDays(today,days || (tokens.includes('next') ? 7 : 0)), 'weekday'); }
  const da = tokens.findIndex(t => DAY_AFTER.has(t));
  if (da >= 0) { used.add(da); if (TOMORROW_TA.has(tokens[da - 1] || '')) used.add(da - 1); return done(addDays(today, 2), 'parso'); }
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], prev = numValue(tokens[i - 1]);
    const n = prev && prev.k === 'n' ? prev.v : NEXT.has(tokens[i - 1] || '') ? 1 : null;
    const eat = () => { used.add(i); if (n != null) used.add(i - 1); };
    if ((U_WEEK.has(t) || U_DAY.has(t) || U_MONTH.has(t) || U_DATE.has(t)) && n != null && (!Number.isInteger(n) || n > 3650)) {
      eat(); return { invalid: true, used };
    }
    if (U_DAY.has(t) && n != null) { eat(); return done(addDays(today, n), 'days'); }
    if (U_WEEK.has(t) && n != null) { eat(); return done(addDays(today, 7 * n), 'weeks'); }
    if (U_MONTH.has(t)) {
      if (tokens.some(x => M_END.has(x))) { used.add(i); return done(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)), 'month-end'); }
      if (n != null) { eat(); return done(addMonths(today, n), 'months'); }
    }
    if (U_DATE.has(t) && prev && prev.k === 'n' && prev.v >= 1 && prev.v <= 31) {
      eat();
      for (let offset = 0; offset < 3; offset++) {
        const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, prev.v));
        if (d >= today && d.getUTCDate() === prev.v) return done(d, 'date');
      }
    }
    if (U_DATE.has(t)) { eat(); return { invalid:true,used }; }
    if (DAY_AFTER.has(t)) { used.add(i); return done(addDays(today, 2), 'parso'); }
    if (TOMORROW_TA.has(t)) { used.add(i); return done(addDays(today, 1), 'kal'); }
    if (TOMORROW.has(t) && hasTak) { used.add(i); return done(addDays(today, 1), 'kal'); }
  }
  return null;
}

// ---------- main entry ----------
function parse(text, today = istToday(), opts = {}) {
  let source = N(text).trim();
  source = source.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_,d,m,y)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
  const isoDates = source.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  source = source.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  // Common verb-first English commands are converted to the same name-first grammar.
  source = source.replace(/^(?:(?:record|add)\s+(?:a\s+)?)?(?:payment|received|collected)\s+(?:of\s+)?([₹\d,.]+)\s+from\s+(.+)$/i, '$2 paid $1')
    .replace(/^(?:give|add|record)\s+(?:credit\s+(?:of\s+)?)?([₹\d,.]+)\s+(?:credit\s+)?to\s+(.+)$/i, '$2 credit $1');
  // English verb-amount-name order is another way to state a credit.
  source = source.replace(/^(?:write|put|charge|add|record)\s+(?:credit\s+(?:of\s+)?)?([\d,.]+)\s+(?:on|to|against|for)\s+(.+)$/i, '$2 credit $1');
  let tokens = normalize(source).split(' ').filter(Boolean);
  while (tokens.length > 1 && FILLERS.has(tokens[0])) tokens.shift();
  const out = { intent: 'unknown', name: null, amount: null, due: null, settle: false, heard: tokens.join(' '), confidence: 0 };
  if (!tokens.length) return out;

  const isKey = t => isWrite(t) || isPayStrong(t) || isPayWeak(t) || isUndo(t) || isRemind(t) || isQuery(t) || numValue(t);
  const known = t => isKey(t) || PARTICLES.has(t) || FILLERS.has(t) || HONORIFICS.has(t) || DUE_WORDS.has(t) || anyFest(t);
  tokens = tokens.flatMap((t, i) => {
    if (i > 3 || known(t)) return [t];   // the name is always spoken first
    return (TAMIL.test(t) ? splitTamil(t) : opts.lang === 'ta' ? splitRoman(t) : null) || [t];
  });
  const firstKey=tokens.findIndex(t => isKey(t) || DUE_WORDS.has(t));
  const p = tokens.findIndex((t, i) => i > 0 && (firstKey<0 || i<firstKey) && PARTICLES.has(t));
  let nameEnd = p >= 0 ? p : firstKey;
  if (nameEnd < 0) nameEnd = tokens.length;
  let nameTokens = tokens.slice(0, nameEnd);
  let rest = tokens.slice(p >= 0 ? p + 1 : nameEnd);
  let particle = p >= 0 ? tokens[p] : null;
  if (nameTokens.some(isKey)) { nameTokens = []; rest = tokens; particle = null; }
  out.name = nameTokens.length ? displayName(nameTokens) : null;
  if (nameTokens.some(t=>['and','aur','और','ਤੇ','आणि','மற்றும்','usko','isko','उसको','him','her','them'].includes(t))) out.name=null;

  const any = fn => rest.some(fn);
  const payParticle = particle != null && PAY_PARTICLES.has(particle);
  const undo = any(isUndo), remind = any(isRemind), query = any(isQuery);
  const pay = any(isPayStrong) || (any(isPayWeak) && payParticle);
  const write = any(isWriteVerb) || (any(isWriteNoun) && !query) || (any(isPayWeak) && !payParticle);

  const due = parseDue(rest, today);
  if (due && !due.invalid) out.due = { iso: due.iso, label: due.label };
  if (due?.invalid || (due && parseDue(rest.map((t,i)=>due.used.has(i)?'':t),today)) ||
      (!due && rest.some(t => TAK.has(t) || U_DATE.has(t) || TOMORROW.has(t) || t==='due'))) out.unclearDue = true;
  if (isoDates.length) {
    const d = new Date(isoDates[0] + 'T00:00Z');
    if (isoDates.length === 1 && !due && Number.isFinite(+d) && iso(d) === isoDates[0]) {
      out.due = { iso: isoDates[0], label: 'date' }; out.unclearDue = false;
    } else out.unclearDue = true;
  }
  const nums = scanNumbers(rest.map((t, i) => (due && due.used.has(i) ? '' : t)));
  out.amount = nums.length ? nums[0].value : null;
  if (nums.length > 1 || unclearMoney(source)) {
    out.amount = null; out.unclearAmount = true;
  }
  out.settle = any(isSettle);

  if (undo) { out.intent = 'undo'; out.confidence = 0.9; }
  else if (remind) { out.intent = 'remind'; out.confidence = 0.9; }
  else if (pay) { out.intent = 'pay'; out.confidence = 0.9; }
  else if (write) { out.intent = 'add'; out.confidence = 0.9; }
  else if ((out.amount != null || out.unclearAmount) && out.name && !query) { out.intent = 'add'; out.unclearType = true; }
  else if (query) { out.intent = out.name ? 'balance' : 'summary'; out.confidence = 0.85; }
  if ((pay && any(isWriteVerb)) || (any(isPayWeak) && !particle && !any(isPayStrong))) out.unclearType = true;
  if (any(t=>['not','never','nahi','nahin','मत','नहीं','नको','नाही','ਨਹੀਂ','இல்லை'].includes(t))) {
    out.intent='unknown'; out.negated=true;
  }
  return out;
}

const ROMAN_COUNT=ROMAN.length, DEVA_COUNT=DEVA.length;
export { parse, normalize, scanNumbers, unclearMoney, skeleton, istToday, iso, addDays, ROMAN_COUNT, DEVA_COUNT };
