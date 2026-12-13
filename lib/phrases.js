'use strict';
/** Spoken replies (to the shopkeeper) and reminder messages (to the customer) in Hindi, Punjabi and Marathi. */

const LANGS = ['hi', 'pa', 'mr', 'ta'];
const MONTHS = {
  hi: 'जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर'.split(' '),
  pa: 'ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ'.split(' '),
  mr: 'जानेवारी फेब्रुवारी मार्च एप्रिल मे जून जुलै ऑगस्ट सप्टेंबर ऑक्टोबर नोव्हेंबर डिसेंबर'.split(' '),
  ta: 'ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்'.split(' '),
};
const fmtDate = (isoStr, lang) => {
  const [, m, d] = isoStr.split('-').map(Number);
  return `${d} ${(MONTHS[lang] || MONTHS.hi)[m - 1]}`;
};
const SHOP = { hi: 'हमारी दुकान', pa: 'ਸਾਡੀ ਦੁਕਾਨ', mr: 'आमचे दुकान', ta: 'எங்கள் கடை' };
const inr = n => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

const P = {
  hi: {
    added: v => `${v.name} के नाम ${v.amount} रुपये लिख दिए${v.due ? `, वापसी ${v.due} तक` : ''}। अब कुल बाकी ${v.total} रुपये।`,
    paid: v => `${v.name} से ${v.amount} रुपये जमा हो गए। ${v.total > 0 ? `अब बाकी ${v.total} रुपये।` : 'अब कोई बाकी नहीं।'}`,
    balance: v => `${v.name} का ${v.total} रुपये बाकी है।`,
    balanceZero: v => `${v.name} का कोई बाकी नहीं है।`,
    summary: v => `कुल ${v.count} लोगों का ${v.total} रुपये बाकी है। सबसे ज़्यादा ${v.topName} का ${v.topAmt} रुपये।`,
    summaryZero: () => 'आज कोई बाकी नहीं है।',
    needName: () => 'किसके नाम पर लिखूँ?',
    needAmount: () => 'कितने रुपये?',
    undone: v => `ठीक है, ${v.name} की ${v.amount} रुपये की आख़िरी एंट्री हटा दी।`,
    nothingToUndo: () => 'हटाने के लिए कोई एंट्री नहीं है।',
    notFound: v => `${v.name} नाम का कोई ग्राहक नहीं मिला।`,
    unknown: () => 'समझ नहीं आया, फिर से बोलिए।',
    remindReady: v => `${v.name} के लिए याद दिलाने का संदेश तैयार है। भेजने के लिए WhatsApp का बटन दबाइए।`,
    reminder: v => `नमस्ते ${v.name}। ${v.shop} की तरफ़ से एक छोटी-सी याद दिलाई: आपके ${inr(v.amount)} रुपये बाकी हैं${v.due ? ` (वादे की तारीख ${v.due})` : ''}। जब सुविधा हो, भिजवा दीजिए। धन्यवाद! 🙏`,
  },
  pa: {
    added: v => `${v.name} ਦੇ ਨਾਮ ${v.amount} ਰੁਪਏ ਲਿਖ ਦਿੱਤੇ${v.due ? `, ਵਾਪਸੀ ${v.due} ਤੱਕ` : ''}। ਹੁਣ ਕੁੱਲ ਬਾਕੀ ${v.total} ਰੁਪਏ।`,
    paid: v => `${v.name} ਤੋਂ ${v.amount} ਰੁਪਏ ਜਮ੍ਹਾ ਹੋ ਗਏ। ${v.total > 0 ? `ਹੁਣ ਬਾਕੀ ${v.total} ਰੁਪਏ।` : 'ਹੁਣ ਕੁਝ ਬਾਕੀ ਨਹੀਂ।'}`,
    balance: v => `${v.name} ਦਾ ${v.total} ਰੁਪਏ ਬਾਕੀ ਹੈ।`,
    balanceZero: v => `${v.name} ਦਾ ਕੁਝ ਬਾਕੀ ਨਹੀਂ।`,
    summary: v => `ਕੁੱਲ ${v.count} ਲੋਕਾਂ ਦਾ ${v.total} ਰੁਪਏ ਬਾਕੀ ਹੈ। ਸਭ ਤੋਂ ਵੱਧ ${v.topName} ਦਾ ${v.topAmt} ਰੁਪਏ।`,
    summaryZero: () => 'ਅੱਜ ਕੁਝ ਬਾਕੀ ਨਹੀਂ।',
    needName: () => 'ਕਿਸ ਦੇ ਨਾਮ ਲਿਖਾਂ?',
    needAmount: () => 'ਕਿੰਨੇ ਰੁਪਏ?',
    undone: v => `ਠੀਕ ਹੈ, ${v.name} ਦੀ ${v.amount} ਰੁਪਏ ਦੀ ਆਖ਼ਰੀ ਐਂਟਰੀ ਹਟਾ ਦਿੱਤੀ।`,
    nothingToUndo: () => 'ਹਟਾਉਣ ਲਈ ਕੋਈ ਐਂਟਰੀ ਨਹੀਂ।',
    notFound: v => `${v.name} ਨਾਮ ਦਾ ਕੋਈ ਗਾਹਕ ਨਹੀਂ ਮਿਲਿਆ।`,
    unknown: () => 'ਸਮਝ ਨਹੀਂ ਆਇਆ, ਦੁਬਾਰਾ ਬੋਲੋ।',
    remindReady: v => `${v.name} ਲਈ ਯਾਦ-ਦਹਾਨੀ ਤਿਆਰ ਹੈ। ਭੇਜਣ ਲਈ WhatsApp ਦਾ ਬਟਨ ਦਬਾਓ।`,
    reminder: v => `ਸਤ ਸ੍ਰੀ ਅਕਾਲ ${v.name} ਜੀ। ${v.shop} ਵੱਲੋਂ ਛੋਟੀ ਜਿਹੀ ਯਾਦ-ਦਹਾਨੀ: ਤੁਹਾਡੇ ${inr(v.amount)} ਰੁਪਏ ਬਾਕੀ ਹਨ${v.due ? ` (ਵਾਅਦੇ ਦੀ ਤਾਰੀਖ਼ ${v.due})` : ''}। ਜਦੋਂ ਸੌਖ ਹੋਵੇ, ਭੇਜ ਦਿਓ। ਧੰਨਵਾਦ! 🙏`,
  },
  mr: {
    added: v => `${v.name} यांच्या नावावर ${v.amount} रुपये लिहिले${v.due ? `, परतफेड ${v.due} पर्यंत` : ''}. आता एकूण बाकी ${v.total} रुपये.`,
    paid: v => `${v.name} कडून ${v.amount} रुपये जमा झाले. ${v.total > 0 ? `आता बाकी ${v.total} रुपये.` : 'आता काहीही बाकी नाही.'}`,
    balance: v => `${v.name} यांचे ${v.total} रुपये बाकी आहेत.`,
    balanceZero: v => `${v.name} यांचे काहीही बाकी नाही.`,
    summary: v => `एकूण ${v.count} जणांचे ${v.total} रुपये बाकी आहेत. सर्वात जास्त ${v.topName} यांचे ${v.topAmt} रुपये.`,
    summaryZero: () => 'आज काहीही बाकी नाही.',
    needName: () => 'कोणाच्या नावावर लिहू?',
    needAmount: () => 'किती रुपये?',
    undone: v => `ठीक आहे, ${v.name} यांची ${v.amount} रुपयांची शेवटची नोंद काढून टाकली.`,
    nothingToUndo: () => 'काढण्यासाठी कोणतीही नोंद नाही.',
    notFound: v => `${v.name} नावाचा ग्राहक सापडला नाही.`,
    unknown: () => 'समजले नाही, पुन्हा सांगा.',
    remindReady: v => `${v.name} यांना आठवण पाठवण्याचा संदेश तयार आहे. पाठवण्यासाठी WhatsApp बटण दाबा.`,
    reminder: v => `नमस्कार ${v.name}. ${v.shop} कडून एक छोटीशी आठवण: तुमचे ${inr(v.amount)} रुपये बाकी आहेत${v.due ? ` (वायद्याची तारीख ${v.due})` : ''}. सोयीनुसार पाठवा. धन्यवाद! 🙏`,
  },
  ta: {
    added: v => `${v.name} பெயரில் ${v.amount} ரூபாய் எழுதிவிட்டேன்${v.due ? `, ${v.due} வரை அவகாசம்` : ''}. இப்போது மொத்த பாக்கி ${v.total} ரூபாய்.`,
    paid: v => `${v.name} அவர்களிடமிருந்து ${v.amount} ரூபாய் வரவு வைத்தேன். ${v.total > 0 ? `இப்போது பாக்கி ${v.total} ரூபாய்.` : 'இப்போது பாக்கி எதுவும் இல்லை.'}`,
    balance: v => `${v.name} அவர்களின் பாக்கி ${v.total} ரூபாய்.`,
    balanceZero: v => `${v.name} அவர்களுக்கு பாக்கி எதுவும் இல்லை.`,
    summary: v => `மொத்தம் ${v.count} பேரிடம் ${v.total} ரூபாய் பாக்கி உள்ளது. அதிகபட்சமாக ${v.topName} அவர்களிடம் ${v.topAmt} ரூபாய்.`,
    summaryZero: () => 'இன்று பாக்கி எதுவும் இல்லை.',
    needName: () => 'யார் பெயரில் எழுத வேண்டும்?',
    needAmount: () => 'எவ்வளவு ரூபாய்?',
    undone: v => `சரி, ${v.name} அவர்களின் ${v.amount} ரூபாய் கடைசிப் பதிவை நீக்கிவிட்டேன்.`,
    nothingToUndo: () => 'நீக்குவதற்கு எந்தப் பதிவும் இல்லை.',
    notFound: v => `${v.name} என்ற வாடிக்கையாளர் கிடைக்கவில்லை.`,
    unknown: () => 'புரியவில்லை, மீண்டும் சொல்லுங்கள்.',
    remindReady: v => `${v.name} அவர்களுக்கான நினைவூட்டல் தயார். அனுப்ப WhatsApp பொத்தானை அழுத்துங்கள்.`,
    reminder: v => `வணக்கம் ${v.name}. ${v.shop} சார்பில் ஒரு சிறிய நினைவூட்டல்: உங்களிடம் ${inr(v.amount)} ரூபாய் பாக்கி உள்ளது${v.due ? ` (தவணை தேதி ${v.due})` : ''}. வசதிப்படி செலுத்திவிடுங்கள். நன்றி! 🙏`,
  },
};

const say = (lang, key, vars = {}) => (P[lang] || P.hi)[key](vars);

module.exports = { LANGS, say, fmtDate, inr, SHOP };
