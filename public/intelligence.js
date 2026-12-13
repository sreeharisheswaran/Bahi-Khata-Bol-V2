import {normalize,scanNumbers,unclearMoney} from './parser.js';

export const Intent=Object.freeze({
  GREETING:'GREETING',CASUAL_CONVERSATION:'CASUAL_CONVERSATION',GENERAL_QUESTION:'GENERAL_QUESTION',
  SHOP_ASSISTANCE:'SHOP_ASSISTANCE',CUSTOMER_LOOKUP:'CUSTOMER_LOOKUP',CREDIT_ENTRY:'CREDIT_ENTRY',
  PAYMENT_ENTRY:'PAYMENT_ENTRY',BALANCE_QUERY:'BALANCE_QUERY',DAILY_REPORT:'DAILY_REPORT',
  BUSINESS_INTELLIGENCE:'BUSINESS_INTELLIGENCE',
  CUSTOMER_MANAGEMENT:'CUSTOMER_MANAGEMENT',CLARIFICATION:'CLARIFICATION',UNKNOWN:'UNKNOWN'
});
export const CONVERSATIONAL_INTENTS=new Set([
  Intent.GREETING,Intent.CASUAL_CONVERSATION,Intent.GENERAL_QUESTION,Intent.SHOP_ASSISTANCE,
  Intent.CUSTOMER_MANAGEMENT
]);

const greeting=/(?:^|[\s,])(?:hello|hi|hey|namaste|namaskar|namaskaram|sat\s*sri\s*akal|assalam|salaam|good\s+(?:morning|afternoon|evening)|नमस्ते|नमस्कार|ਸਤ\s*ਸ੍ਰੀ\s*ਅਕਾਲ|வணக்கம்|सुप्रभात)(?=$|[\s,.!])/iu;
const wellbeing=/(?:how\s+are\s+you|how'?s\s+it\s+going|kaise\s+ho|kaise\s+hain|kaisa\s+hai|kya\s+haal|sab\s+theek|\u0915\u0948\u0938\u0947\s+\u0939\u094B|\u0915\u0948\u0938\u0947\s+\u0939\u0948\u0902|\u0915\u094D\u092F\u093E\s+\u0939\u093E\u0932|ਕਿਵੇਂ\s+ਹੋ|कसे\s+आहात|எப்படி\s+இருக்கிறீர்கள்|eppadi\s+irukeenga)/iu;
const thanks=/(?:^|[\s,])(?:thank\s+you|thanks|dhanyavaad|dhanyawad|shukriya|ਧੰਨਵਾਦ|धन्यवाद|आभार|நன்றி|nandri)(?=$|[\s,.!])/iu;
const praise=/(?:^|[\s,])(?:good\s+job|well\s+done|awesome|brilliant|nice\s+work|great\s+job|you(?:'re|\s+are)\s+(?:the\s+)?best|smart|shabash|shaabash|zabardast|kamaal|wah|maza\s+aa\s+gaya|शाबाश|ज़बरदस्त|कमाल)(?=$|[\s,.!])/iu;
const farewell=/(?:^|[\s,])(?:good\s*night|bye|goodbye|see\s+you|take\s+care|shubh\s*ratri|khuda\s+hafiz|alvida|kal\s+milte|chalte\s+hain|dukaan\s+band|closing\s+time|शुभ\s+रात्रि|कल\s+मिलते)(?=$|[\s,.!])/iu;
const identity=/(?:who\s+are\s+you|what\s+are\s+you|your\s+name|what(?:'s|\s+is)\s+your\s+name|are\s+you\s+(?:jarvis|ai|human|real|a\s+bot|a\s+robot)|be\s+like\s+jarvis|talk\s+like\s+jarvis|tu\s+kaun|tum\s+kaun|aap\s+kaun|tumhara\s+naam|aapka\s+naam|तुम\s+कौन|आप\s+कौन|तुम्हारा\s+नाम)/iu;
const joke=/(?:tell\s+(?:me\s+)?a\s+joke|joke\s+sunao|koi\s+joke|hasao|make\s+me\s+laugh|चुटकुला|जोक|ਹਾਸਾ|ਜੋਕ|विनोद|நகைச்சுவை|ஜோக்|joke)/iu;
const capability=/(?:what\s+can\s+you\s+do|what\s+do\s+you\s+do|your\s+features|tum\s+kya\s+kar\s+sakte|kya\s+kaam\s+kar|तुम\s+क्या\s+कर\s+सकते|ਤੁਸੀਂ\s+ਕੀ\s+ਕਰ|तुम्ही\s+काय\s+कर|என்ன\s+செய்ய\s+முடியும்)/iu;
const tired=/(?:i(?:'m| am)\s+(?:very\s+|so\s+)?tired|exhausted|thak\s+gay|neend\s+aa|थक\s+गय|ਥੱਕ\s+ਗਇ|थकलो|களைப்பா|tired)/iu;
const busy=/(?:very\s+busy|it(?:'s|\s+has)\s+been\s+busy|bahut\s+busy|kaam\s+bahut|bheed\s+hai|rush\s+hai|काम\s+बहुत|ਬਹੁਤ\s+ਕੰਮ|खूप\s+काम|மிகவும்\s+பிஸி|busy\s+day)/iu;
const slow=/(?:business\s+(?:is\s+)?(?:very\s+)?slow|sales\s+(?:are\s+|is\s+)?slow|dheema|mandi|koi\s+grahak\s+nahi|sannata|धंधा\s+धीमा|बिक्री\s+कम|ਕਾਰੋਬਾਰ\s+ਧੀਮਾ|धंदा\s+मंद|வியாபாரம்\s+மந்தமா|slow\s+today)/iu;
const advice=/(?:increase\s+sales|more\s+customers|grow\s+(?:the\s+)?business|improve\s+sales|sales\s+badha|dhanda\s+badha|profit\s+kaise\s+badha|munafa\s+badha|festival\s+(?:plan|stock)|business\s+tips?|suggestion\s+do|बिक्री\s+बढ़|धंधा\s+बढ़|ਵਿਕਰੀ\s+ਵਧਾ|ਕਾਰੋਬਾਰ\s+ਵਧਾ|विक्री\s+वाढ|விற்பனை\s+அதிகரிக்க)/iu;
const mood=/(?:business\s+is\s+(?:good|great|fine|booming)|it(?:'s|\s+is)\s+(?:good|great|fine)|accha\s+chal|badhiya\s+chal|mast\s+chal|अच्छा\s+चल|ਵਧੀਆ\s+ਚਲ|छान\s+चाल|நல்லா\s+போகுது)/iu;
const smalltalk=/(?:chai\s+pi|coffee|khana\s+khaya|bore\s+ho\s+raha|bored|how'?s\s+life|kya\s+chal\s+raha\s+hai|time\s+pass|motivate\s+me|feel\s+stressed|tension\s+ho\s+rahi|tension\s+hai)/iu;
const assistantQuestion=/(?:how\s+do\s+you\s+work|how\s+can\s+you\s+help|what\s+is\s+a\s+ledger|what\s+is\s+udhaar|what\s+is\s+fifo|fifo\s+kya\s+hai|explain\s+(?:a\s+)?(?:ledger|credit|balance|collection|fifo))/iu;
const navCommand=/^(?:please\s+|bahi[,\s]+)?(?:open|show|go\s+to|take\s+me\s+to|switch\s+to|kholo|khol\s+do|dikhao|dikha\s+do|chalo)\s+(?:the\s+)?(dashboard|overview|morning\s+(?:briefing|intelligence)|daily\s+briefing|customers?|stock|expenses|transactions|ledger|reports?|reminders?|settings?|device(?:\s+outbox)?)[.!।?]?$/iu;
const reminderDirect=/(?:remind(?:er)?|yaad\s+dila(?:o|na| dena)|याद\s+दिला|निवेदन|नोटिस|whatsapp\s+bhej)/iu;

const paymentAction=/(?:paid|payment|repaid|collected|जमा|दिए|दिया|दिये|ਜਮ੍ਹਾ|ਦਿੱਤੇ|दिले|मिळाले|கொடுத்தார்|கட்டினார்|kattinaar|koduthaar|kattin|diye|diya|dile|aale|mile)/iu;
const creditAction=/(?:credit|udhaar|udhar|उधार|ਉਧਾਰ|कर्ज|கடன்|likh|likho|likh\s+do|likha|लिख|ਲਿਖ|लिहा|எழுது|ezhuthu|write|put|charge)/iu;
const entryAction=/(?:entry|transaction|post\s+it|record\s+(?:it|this)|एंट्री|ਲਿਖਾਈ|नोंद|பதிவு)/iu;
const balanceAction=/(?:balance|outstanding|owes?|owe|due|baaki|baki|udhaar|udhar|hisaab|hisab|khata|khate|बाकी|उधार|हिसाब|खाता|ਬਾਕੀ|ਉਧਾਰ|ਹਿਸਾਬ|ਖਾਤਾ|बाकी|उधार|हिशोब|खाते|பாக்கி|கடன்|கணக்கு)/iu;
const reportAction=/(?:collected|collection|collections|how\s+much\s+(?:money\s+)?did\s+i\s+collect|vasooli|paisa\s+aaya|paise\s+aaye|jama\s+hua|cash\s+sales|bikri|summary|din\s+ka\s+hisaab|aaj\s+ka\s+hisaab|वसूली|पैसा\s+आया|पैसे\s+आए|जमा\s+हुआ|बिक्री|सारांश|दिन\s+का\s+हिसाब|ਵਸੂਲੀ|ਪੈਸੇ\s+ਆਏ|ਵਿਕਰੀ|ਸਾਰਾਂਸ਼|வசூல்|பணம்\s+வந்தது|விற்பனை|சுருக்கம்)/iu;
const businessIntelligenceAction=/(?:(?:complete|full|poora|pura|morning|subah\s+ka|daily)\s+(?:business\s+|shop\s+)?(?:update|briefing|brief|haal)|morning\s+intelligence|(?:mera|hamara|apna|my|the)?\s*(?:business|shop|dhanda|karobar|vyapar|dukaan)\s+(?:kaisa\s+chal\s+raha|kaisa\s+hai|ka\s+haal|health|status)|how\s+(?:is|are)\s+(?:my|the)\s+(?:business|shop)(?:\s+(?:doing|going))?|(?:what\s+should\s+i\s+(?:do|focus\s+on)|what(?:'s|\s+is)\s+urgent|anything\s+urgent|what\s+needs\s+attention|sabse\s+(?:pehle|zaroori)\s+kya|abhi\s+kya\s+karun|kya\s+focus\s+karun|koi\s+urgent|what\s+happened\s+yesterday|kal\s+kya\s+hua)|\b(?:profit|munafa|fayda|kamai|pnl|p&l|kharcha|kharch|expense|expenses|cash\s*flow|cashflow|overdue|reorder|low\s+stock|out\s+of\s+stock)\b|sabse\s+(?:zyada|jada)\s+bikne|best\s+selling|top\s+selling|top\s+product|stock\s+(?:khatam|jaldi|alert|warning)|maal\s+khatam|लाभ|मुना[फफ़]ा|न[फफ़]ा|[फफ़]ायदा|प्रॉ[फफ़]िट|खर्च|खर्चा|ओवरड्यू|कस्टमर|स्टॉक\s*(?:खत्म|चेतावनी|कम|अलर्ट)|कम\s+स्टॉक|बि[जज़]नेस\s*कैसा|धंधा\s*कैसा|व्यापार\s*कैसा|पूरा\s+(?:बि[जज़]नेस\s+)?अपडेट|सुबह\s+का\s+अपडेट|सबसे\s+[जज़]?यादा\s+बिकने|அதிகம்\s+விற்கும்|ஸ்டாக்\s+குறைவு|செலவு)/iu;
const managementAction=/(?:add|create|new|delete|remove|edit|update|customer|account|grahak|khata|ग्राहक|खाता|ਗਾਹਕ|ਖਾਤਾ|ग्राहक|खाते|வாடிக்கையாளர்|கணக்கு)/iu;
const manageVerb=/(?:add|create|new|delete|remove|edit|update|जोड़|नया|हटा|बदल|ਜੋੜ|ਨਵਾਂ|ਹਟਾ|ਬਦਲ|जोड|नवीन|काढ|बदल|சேர்|புதிய|நீக்க|திருத்த)/iu;
const lookupAction=/(?:^|[\s,])(?:show|find|search|open|lookup|dikhao|dikha|batao|बताओ|दिखाओ|ਦੱਸ|ਦਿਖਾ|दाखव|दाखवा|காட்டு|தேடு)(?=$|[\s,.!])/iu;
const question=/(?:\?|¿|(?:^|\s)(?:what|why|how|when|where|who|which|can|could|would|should|is|are|do|does|kya|kyun|kyon|kaise|kab|kis|kaun|kitna|kitne|kitni|क्या|क्यों|कैसे|कब|किस|कौन|कितना|कितने|ਕੀ|ਕਿਉਂ|ਕਿਵੇਂ|ਕਦੋਂ|ਕਿਸ|ਕੌਣ|ਕਿੰਨਾ|काय|का|कसे|कधी|कोण|किती|என்ன|ஏன்|எப்படி|எப்போது|யார்|எவ்வளவு)(?:\s|$))/iu;
const accountAdvice=/(?:should\s+i\s+(?:give|lend|extend|trust)|aur\s+(?:udhaar|udhar|credit)\s+(?:doon|dun|du|de\s+doon|dena\s+chahiye)|doon\s+kya|kaisa\s+(?:grahak|customer|khata)\s+hai|tell\s+me\s+about|kya\s+scene\s+hai|(?:is|are)\s+[\p{L}\p{M} -]+\s+(?:safe|reliable|trustworthy|good\s+for))/iu;

function questionsAboutBalance(norm){
  return balanceAction.test(norm) && /(?:kitna|how\s+much|owe|baaki|baki|balance|outstanding)/iu.test(norm);
}
function knownCustomer(norm,customers=[],aliases=[]){
  const names=[];
  for(const customer of customers)if(customer?.name)names.push(normalize(customer.name));
  for(const alias of aliases){
    if(!alias)continue;
    if(alias.name)names.push(normalize(alias.name));
    for(const name of alias.names || [])if(name)names.push(normalize(name));
  }
  names.sort((a,b)=>b.length-a.length);
  return names.find(name=>name && (' '+norm+' ').includes(' '+name+' ')) || null;
}
function reportKind(norm){
  return /(?:summary|din\s+ka\s+hisaab|aaj\s+ka\s+hisaab|business\s+kaisa|aaj\s+business|सारांश|दिन\s+का\s+हिसाब|ਸਾਰਾਂਸ਼|சுருக்கம்)/iu.test(norm)?'daily':'collections';
}
const navPages={
  dashboard:'overview',overview:'overview',
  'morning briefing':'morning','morning intelligence':'morning','daily briefing':'morning',
  customer:'customers',customers:'customers',
  stock:'business',expenses:'business',
  transaction:'transactions',transactions:'transactions',ledger:'transactions',
  report:'reports',reports:'reports',
  reminder:'reminders',reminders:'reminders',
  settings:'settings',
  device:'device','device outbox':'device'
};
const navNames={
  en:{overview:'Business Dashboard',morning:'Morning Intelligence',customers:'Customers',business:'Stock & Expenses',transactions:'Transactions',reports:'Reports',reminders:'Reminders',settings:'Settings',device:'Device Outbox'},
  hinglish:{overview:'Business Dashboard',morning:'Morning Intelligence',customers:'Customers',business:'Stock & Expenses',transactions:'Transactions',reports:'Reports',reminders:'Reminders',settings:'Settings',device:'Device Outbox'},
  hi:{overview:'बिज़नेस डैशबोर्ड',morning:'मॉर्निंग इंटेलिजेंस',customers:'ग्राहक',business:'स्टॉक और खर्च',transactions:'लेन-देन',reports:'रिपोर्ट',reminders:'रिमाइंडर',settings:'सेटिंग्स',device:'डिवाइस आउटबॉक्स'}
};
function formatInr(n){return '₹'+new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(Number(n||0));}
function istHour(now=Date.now()){return (new Date(now).getUTCHours()+5+(new Date(now).getUTCMinutes()>=30?1:0))%24;}
const otherPeriod=/(?:\b(?:last|this|next|previous)\s+(?:week|month|year|quarter)|\b(?:weekly|monthly|yearly|quarterly)\b|पिछले\s+(?:हफ्ते|महीने|साल)|इस\s+(?:हफ्ते|महीने|साल)|गेल्या\s+(?:आठवड्या|महिन्याच्या)|ਪਿਛਲੇ\s+(?:ਹਫ਼ਤੇ|ਮਹੀਨੇ|ਸਾਲ)|கடந்த\s+(?:வாரம்|மாதம்|ஆண்டு))/iu;
export function classifyIntent(text,context={}){
  const original=String(text || '').trim();
  if(!original)return {intent:Intent.UNKNOWN,financial:false,confidence:1,reason:'empty'};
  const norm=context.normalized || normalize(original),customerName=knownCustomer(norm,context.customers,context.aliases);
  const numbers=scanNumbers(norm.split(' ').filter(Boolean)),moneyAmbiguous=unclearMoney(original) || numbers.length>1;
  const questionCue=question.test(original) || question.test(norm);
  const payment=paymentAction.test(norm),credit=creditAction.test(norm),entry=entryAction.test(norm),financialVerb=payment || credit || entry;
  const nav=original.match(navCommand);
  if(nav){
    const rawPage=nav[1].toLowerCase().replace(/\s+/g,' ');
    const targetPage=navPages[rawPage];
    if(targetPage)return {intent:Intent.SHOP_ASSISTANCE,financial:false,confidence:.96,topic:'navigate',targetPage};
  }
  if(manageVerb.test(norm) && managementAction.test(norm) && /\b(?:customer|account|grahak|khata|ग्राहक|खाता|ਗਾਹਕ|ਖਾਤਾ|ग्राहक|खाते|வாடிக்கையாளர்|கணக்கு|customers)\b/iu.test(norm))
    return {intent:Intent.CUSTOMER_MANAGEMENT,financial:false,confidence:.92,customerName};
  if((customerName || context.focusName) && accountAdvice.test(norm) && !numbers.length)
    return {intent:Intent.BALANCE_QUERY,financial:true,confidence:.93,customerName:customerName || null,question:true,advice:true};
  if(businessIntelligenceAction.test(norm) && !advice.test(norm) && !(financialVerb && numbers.length))
    return {intent:Intent.BUSINESS_INTELLIGENCE,financial:true,confidence:.94,customerName};
  if(balanceAction.test(norm) && !/\b(?:likh|write|put|charge|paid|diye|diya|jama)\b/iu.test(norm) && (questionCue || (customerName && !numbers.length)))
    return {intent:Intent.BALANCE_QUERY,financial:true,confidence:.92,customerName,question:questionCue};
  if(financialVerb && (numbers.length || (customerName && (payment || credit || entry)))){
    if(moneyAmbiguous || (payment && credit && !questionsAboutBalance(norm)))
      return {intent:Intent.CLARIFICATION,financial:true,confidence:.9,reason:'multiple-financial-readings',amounts:numbers.map(n=>n.value),customerName,question:questionCue};
    return {intent:payment?Intent.PAYMENT_ENTRY:Intent.CREDIT_ENTRY,financial:true,confidence:.94,customerName,amount:numbers[0]?.value ?? null,question:questionCue};
  }
  if(financialVerb && customerName && !questionCue)
    return {intent:payment?Intent.PAYMENT_ENTRY:Intent.CREDIT_ENTRY,financial:true,confidence:.82,customerName,question:false};
  if(reportAction.test(norm) && !advice.test(norm) && !otherPeriod.test(norm))
    return {intent:Intent.DAILY_REPORT,financial:true,confidence:.88,customerName,report:reportKind(norm)};
  if(customerName && lookupAction.test(norm) && !balanceAction.test(norm))
    return {intent:Intent.CUSTOMER_LOOKUP,financial:false,confidence:.78,customerName};
  if(greeting.test(original))return {intent:Intent.GREETING,financial:false,confidence:.98,wellbeing:wellbeing.test(original)};
  if(farewell.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.96,topic:'farewell'};
  if(praise.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.95,topic:'praise'};
  if(identity.test(original))return {intent:Intent.GENERAL_QUESTION,financial:false,confidence:.94,topic:'identity'};
  if(joke.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.96,topic:'joke'};
  if(thanks.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.96,topic:'thanks'};
  if(capability.test(original))return {intent:Intent.SHOP_ASSISTANCE,financial:false,confidence:.95,topic:'capability'};
  if(advice.test(original))return {intent:Intent.SHOP_ASSISTANCE,financial:false,confidence:.9,topic:'advice'};
  if(tired.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.94,topic:'tired'};
  if(slow.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.92,topic:'slow'};
  if(busy.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.92,topic:'busy'};
  if(wellbeing.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.94,topic:'wellbeing'};
  if(mood.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.85,topic:'busy'};
  if(smalltalk.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.86,topic:'smalltalk'};
  if(questionCue && assistantQuestion.test(original))return {intent:Intent.GENERAL_QUESTION,financial:false,confidence:.78};
  return {intent:Intent.UNKNOWN,financial:false,confidence:.5,needsReminder:reminderDirect.test(norm)};
}

const languages={
  en:{
    greeting:['Morning, boss. Systems ready — what are we tackling at the counter?','Hello, boss! Sharp and standing by for the shop. What\'s first today?'],
    wellbeing:'I\'m doing great, boss — all systems sharp and watching over the shop for you.',
    busy:'Love hearing the counter is busy, boss. Want me to check today\'s collections?',
    slow:'Slow days happen, boss. Even quiet hours are useful — we can review overdue dues or check which items need restocking. Want me to pull them up?',
    tired:'Take a breather, boss — you\'ve earned it. I\'m keeping an eye on your dues and shop figures; just call on me when ready.',
    thanks:['Anytime, boss. Right here whenever you need a hand.','Always a pleasure, boss. What\'s our next move?'],
    praise:['Appreciate it, boss. Just keeping your counter running like clockwork.','Glad that helped, boss. Standing by for the next move.'],
    farewell:'Signing off smoothly, boss. Have a restful evening — I\'ll keep your records safe till morning.',
    identity:'I\'m Bahi, boss — your shop\'s digital right hand. Think of me as Jarvis for your counter: I watch balances, collections, profit, and stock so nothing slips past you.',
    joke:['Why did the ledger go to the gym? It wanted to improve its balance.','Why do shopkeepers love calm mornings? Because the books are balanced before the chai cools down.'],
    capability:'Ask me anything about your business, boss — today\'s profit, overdue parties, fast-selling items, low stock, or just speak an entry in your own language and I\'ll organize it.',
    advice:'Focus on your fast-moving staples, check overdue accounts before issuing fresh credit, and keep high-margin items stocked. Want me to inspect today\'s business pulse?',
    smalltalk:'Right here with you, boss. Quiet minute at the counter? Ask me about your profit, stock alerts, or overdue accounts anytime.',
    general:'I\'m built to run the counter alongside you, boss — ask about profit, dues, overdue accounts, stock warnings, or record an entry in plain words.',
    unknown:'Tell me what you want to check or record, boss — profit, overdue accounts, low stock, a party balance, or an entry.',
    management:'You can add or edit parties in the Customers tab, boss. Or tell me a name and rupees to start an entry right here.',
    lookup:'Give me the account name, boss, and I\'ll pull up their balance straight away.',
    clarification:'I picked up more than one figure or intention there. Give me a single figure and say whether it\'s credit or a payment.'
  },
  hinglish:{
    greeting:['Namaste boss! Poora system taiyaar hai — aaj dukaan mein sabse pehle kya dekhein?','Hello boss! Main haazir hoon. Dukaan ka kya haal chal raha hai aaj?'],
    wellbeing:'Main bilkul badhiya hoon, boss! Poori tarah taiyaar. Aaj dukaan ke liye kya plan hai?',
    busy:'Bahut badhiya! Counter chal raha hai to maza aata hai. Aaj ki collections check karun?',
    slow:'Dheere din bhi aate hain, boss. Chaho to abhi overdue accounts ya fast-moving stock dekh lete hain taaki cash flow tez ho — check karun?',
    tired:'Thoda aaram kijiye, boss — main yahin hisaab aur stock par nazar rakhe hoon. Jab ready hon bas bol dijiyega.',
    thanks:['Hamesha haazir hoon, boss!','Koi baat nahi, boss. Agla kaam bataiye.'],
    praise:['Shukriya boss! Bas dukaan ekdum smooth chalni chahiye.','Always at your service, boss! Agla kya dekhna hai?'],
    farewell:'Shubh ratri, boss! Saare records surakshit hain. Kal subah milte hain — aaram kijiye.',
    identity:'Main Bahi hoon, boss — aapki dukaan ka Jarvis. Udhaar, vasooli, profit, aur stock par har waqt nazar rakhta hoon taaki aapko sirf business par dhyan dena pade.',
    joke:['Hisaab gym kyun gaya? Kyunki uska balance sudharna tha!','Dukaandar ki sabse badi taakat kya hai? Garam chai aur zero overdue!'],
    capability:'Boss, mujhse seedha baat kijiye — udhaar ya payment likhwana ho, kisi ka hisaab check karna ho, is mahine ka profit jaanna ho, ya overdue reminders bhejne hon. Sab sambhal loonga.',
    advice:'Jo saman sabse zyada chalta hai uska stock tight rakhein, purane overdue walon par nazar rakhein, aur regular buyers ko chhote combo offers dein. Aaj ka poora update dekhna hai?',
    smalltalk:'Yahin hoon boss, aapke saath! Thoda waqt ho to aaj ki vasooli ya stock status check kar lein?',
    general:'Main aapki dukaan ka smart partner hoon, boss — profit, overdue accounts, stock warnings, ya koi nayi entry, seedha poochhiye.',
    unknown:'Boss, seedha boliye kya dekhna ya likhna hai — aaj ka update, kisi ka balance, overdue list, ya koi entry.',
    management:'Naya khata add ya edit karne ke liye Customers kholein, boss — ya seedha naam aur rakam boliye, main entry shuru kar deta hoon.',
    lookup:'Naam batayein, boss — turant unka poora hisaab nikalta hoon.',
    clarification:'Mujhe ek se zyada rakam ya baat sunai di. Ek rakam aur saaf bata dein — udhaar likhun ya jama?'
  },
  hi:{
    greeting:'नमस्ते बॉस! पूरा सिस्टम तैयार है — आज दुकान में सबसे पहले क्या देखें?',
    wellbeing:'मैं बिल्कुल ठीक हूँ, बॉस! पूरी तरह तैयार। आज धंधा कैसा चल रहा है?',
    busy:'बहुत बढ़िया, बॉस! धंधा ऐसे ही चमकता रहे। आज की वसूली देखूँ?',
    slow:'धीमे दिन भी आते हैं, बॉस। चाहें तो अभी ओवरड्यू खाते या तेज़ बिकने वाला स्टॉक देख लें ताकि कैश फ्लो बढ़े — देखूँ?',
    tired:'थोड़ा आराम कीजिए, बॉस। दुकान का हिसाब मैं संभाले हुए हूँ।',
    thanks:'हमेशा हाज़िर हूँ, बॉस। बताइए अगला काम क्या है?',
    praise:'धन्यवाद बॉस! बस आपकी दुकान ऐसे ही शानदार चलती रहे।',
    farewell:'शुभ रात्रि, बॉस! सारा हिसाब सुरक्षित है। कल सुबह मिलते हैं।',
    identity:'मैं बही हूँ, बॉस — आपकी दुकान का डिजिटल पार्टनर। उधार, वसूली, मुनाफ़ा और स्टॉक सब पर नज़र रखता हूँ।',
    joke:'हिसाब जिम क्यों गया? क्योंकि उसका बैलेंस सुधारना था!',
    capability:'मैं उधार और भुगतान दर्ज कर सकता हूँ, बकाया बता सकता हूँ, मुनाफ़ा और खर्च का विश्लेषण दे सकता हूँ, और याद दिलाने के संदेश तैयार कर सकता हूँ।',
    advice:'तेज़ बिकने वाले सामान का स्टॉक पूरा रखें, पुराने ओवरड्यू खातों पर ध्यान दें, और नियमित खरीदारों को छोटे कॉम्बो दें। आज की वसूली देखूँ?',
    smalltalk:'यहीं हूँ बॉस, आपकी सेवा में! आज का बिज़नेस अपडेट देखना चाहेंगे?',
    general:'मैं आपकी दुकान, मुनाफ़े, स्टॉक और वसूली में सीधी मदद कर सकता हूँ। अपने शब्दों में पूछिए।',
    unknown:'बॉस, साफ बताइए क्या देखना या लिखना है — आज का अपडेट, बकाया, स्टॉक या कोई नई एंट्री।',
    management:'नया खाता जोड़ने या बदलने के लिए Customers खोलें, या सीधे नाम और रकम बताइए।',
    lookup:'नाम बताइए बॉस, मैं तुरंत उनका हिसाब निकालता हूँ।',
    clarification:'मुझे एक से ज़्यादा रकम या बात सुनाई दी। एक रकम बताइए और साफ़ कीजिए कि उधार है या भुगतान।'
  },
  pa:{
    greeting:'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਬੌਸ! ਮੈਂ ਤਿਆਰ ਹਾਂ। ਅੱਜ ਦੁਕਾਨ ਲਈ ਕੀ ਕਰਨਾ ਹੈ?',
    wellbeing:'ਮੈਂ ਬਿਲਕੁਲ ਠੀਕ ਹਾਂ, ਬੌਸ! ਦੁਕਾਨ ਲਈ ਮੈਂ ਤਿਆਰ ਹਾਂ। ਅੱਜ ਕਾਰੋਬਾਰ ਕਿਵੇਂ ਚੱਲ ਰਿਹਾ ਹੈ?',
    busy:'ਬਹੁਤ ਵਧੀਆ! ਕਾਰੋਬਾਰ ਇੰਝ ਹੀ ਵਧਦਾ ਰਹੇ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖਾਂ?',
    slow:'ਧੀਮੇ ਦਿਨ ਵੀ ਆਉਂਦੇ ਹਨ, ਬੌਸ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖੀਏ ਜਾਂ ਛੋਟਾ ਆਫਰ ਸੋਚੀਏ ਜੋ ਪੁਰਾਣੇ ਗਾਹਕ ਨੂੰ ਵਾਪਸ ਲਿਆਵੇ।',
    tired:'ਆਰਾਮ ਕਰੋ, ਬੌਸ। ਦੁਕਾਨ ਦਾ ਹਿਸਾਬ ਮੈਂ ਸੰਭਾਲਦਾ ਹਾਂ।',
    thanks:'ਕੋਈ ਗੱਲ ਨਹੀਂ, ਬੌਸ। ਮੈਂ ਦੁਕਾਨ ਲਈ ਹਾਂ।',
    praise:'ਸ਼ੁਕਰੀਆ ਬੌਸ! ਦੱਸੋ ਅਗਲਾ ਕੰਮ ਕੀ ਹੈ?',
    farewell:'ਸ਼ੁਭ ਰਾਤ, ਬੌਸ! ਸਾਰਾ ਹਿਸਾਬ ਸੁਰੱਖਿਅਤ ਹੈ। ਕੱਲ੍ਹ ਮਿਲਦੇ ਹਾਂ।',
    identity:'ਮੈਂ ਬਹੀ ਹਾਂ, ਬੌਸ — ਤੁਹਾਡੀ ਦੁਕਾਨ ਦਾ ਸਮਾਰਟ ਸਾਥੀ।',
    joke:'ਹਿਸਾਬ ਜਿਮ ਕਿਉਂ ਗਿਆ? ਕਿਉਂਕਿ ਉਸਦਾ ਬੈਲੰਸ ਸੁਧਾਰਨਾ ਸੀ।',
    capability:'ਮੈਂ ਉਧਾਰ ਅਤੇ ਭੁਗਤਾਨ ਦਰਜ ਕਰ ਸਕਦਾ ਹਾਂ, ਗਾਹਕ ਦਾ ਬਾਕੀ ਬਤਾ ਸਕਦਾ ਹਾਂ, ਵਸੂਲੀ ਦਾ ਸਾਰ ਦੇ ਸਕਦਾ ਹਾਂ, ਯਾਦ ਦਿਲਾਉਣ ਦੀ ਤਿਆਰੀ ਕਰ ਸਕਦਾ ਹਾਂ, ਅਤੇ ਦੁਕਾਨ ਦੇ ਸਵਾਲਾਂ ਦਾ ਜਵਾਬ ਦੇ ਸਕਦਾ ਹਾਂ। ਆਪਣੀ ਗੱਲ ਆਮ ਬੋਲੀ ਵਿੱਚ ਕਹੋ।',
    advice:'ਤੇਜ਼ ਵਿਕਣ ਵਾਲੇ ਸਾਮਾਨ ਵੱਲ ਧਿਆਨ ਦਿਓ, ਨਿਯਮਿਤ ਗਾਹਕਾਂ ਨੂੰ ਨਾਮ ਨਾਲ ਬੁਲਾਓ, ਅਤੇ ਇੱਕ ਪ੍ਰਸਿੱਧ ਸਾਮਾਨ ਉੱਤੇ ਛੋਟਾ ਬੰਡਲ ਅਜ਼ਮਾਓ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖ ਕੇ ਦੱਸ ਸਕਦਾ ਹਾਂ ਕਿ ਕੀ ਚੱਲ ਰਿਹਾ ਹੈ।',
    smalltalk:'ਮੈਂ ਇੱਥੇ ਹੀ ਹਾਂ ਬੌਸ! ਅੱਜ ਦਾ ਕਾਰੋਬਾਰੀ ਹਾਲ ਦੇਖੀਏ?',
    general:'ਮੈਂ ਤੁਹਾਡੀ ਦੁਕਾਨ, ਗਾਹਕ, ਉਧਾਰ, ਭੁਗਤਾਨ ਅਤੇ ਵਸੂਲੀ ਵਿੱਚ ਸਭ ਤੋਂ ਵਧੀਆ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ। ਆਪਣੇ ਸ਼ਬਦਾਂ ਵਿੱਚ ਪੁੱਛੋ।',
    unknown:'ਬੌਸ, ਮੈਂ ਠੀਕ ਤਰ੍ਹਾਂ ਸਮਝ ਨਹੀਂ ਸਕਿਆ। ਗਾਹਕ, ਭੁਗਤਾਨ, ਅੱਜ ਦੀ ਵਸੂਲੀ, ਜਾਂ ਦੁਕਾਨ ਦੇ ਕਿਸੇ ਕੰਮ ਬਾਰੇ ਦੱਸੋ।',
    management:'ਗਾਹਕ ਜੋੜਨ ਜਾਂ ਬਦਲਣ ਲਈ ਬਿਜ਼ਨਸ ਡੈਸ਼ਬੋਰਡ ਵਿੱਚ Customers ਖੋਲ੍ਹੋ। ਉਧਾਰ ਦਰਜ ਕਰਨਾ ਹੈ ਤਾਂ ਨਾਮ ਅਤੇ ਰਕਮ ਦੱਸੋ।',
    lookup:'ਗਾਹਕ ਦਾ ਨਾਮ ਦੱਸੋ, ਮੈਂ ਉਸਦਾ ਬਾਕੀ ਦੇਖ ਲਵਾਂਗਾ।',
    clarification:'ਮੈਨੂੰ ਇੱਕ ਤੋਂ ਵੱਧ ਰਕਮ ਜਾਂ ਕੰਮ ਸੁਣਾਈ ਦਿੱਤੇ। ਇੱਕ ਹੀ ਰਕਮ ਦੱਸੋ ਅਤੇ ਸਾਫ਼ ਕਰੋ ਕਿ ਉਧਾਰ ਹੈ ਜਾਂ ਭੁਗਤਾਨ।'
  },
  mr:{
    greeting:'नमस्कार बॉस! मी तयार आहे. आज दुकानासाठी काय करायचे आहे?',
    wellbeing:'मी मस्त आहे, बॉस! दुकानासाठी मी तयार आहे. आज धंदा कसा चालू आहे?',
    busy:'छान! धंदा असाच वाढत राहो. आजची वसुली बघू?',
    slow:'हळू दिवसही येतात, बॉस. आजची वसुली बघू या किंवा जुने ग्राहक परत आणणारा छोटा ऑफर विचारू या.',
    tired:'आराम करा, बॉस. दुकानाचा हिशोब मी सांभाळतो.',
    thanks:'काही हरकत नाही, बॉस. मी दुकानासाठी आहे.',
    praise:'धन्यवाद बॉस! सांगा पुढचे काम काय?',
    farewell:'शुभ रात्री, बॉस! सर्व नोंदी सुरक्षित आहेत. उद्या भेटू.',
    identity:'मी बही आहे, बॉस — तुमच्या दुकानाचा डिजिटल भागीदार.',
    joke:'खाते जिमला का गेले? कारण त्याची बॅलन्स सुधारायची होती.',
    capability:'मी उधार आणि पेमेंट नोंदवू शकतो, ग्राहकाची बाकी सांगू शकतो, वसुलीचा सारांश देऊ शकतो, आठवण तयार करू शकतो, आणि दुकानाच्या प्रश्नांची उत्तरे देऊ शकतो. तुमच्या शब्दांत सांगा.',
    advice:'वेगाने विकणारे साहित्य पाहा, नियमित ग्राहकांना नावाने हाक मारा, आणि एका लोकप्रिय वस्तूवर छोटा बंडल वापरून पाहा. आजची वसुली बघून काय चालले आहे ते सांगू शकतो.',
    smalltalk:'इथेच आहे बॉस! आजचा बिझनेस अपडेट पाहायचा का?',
    general:'मी तुमची दुकान, ग्राहक, उधार, पेमेंट आणि वसुली यात सर्वात चांगली मदत करू शकतो. तुमच्या शब्दांत विचारा.',
    unknown:'बॉस, मला नीट समजले नाही. ग्राहक, पेमेंट, आजची वसुली, किंवा दुकानाच्या कामाबद्दल सांगा.',
    management:'ग्राहक जोडण्यासाठी किंवा बदलण्यासाठी बिझनेस डॅशबोर्डमध्ये Customers उघडा. उधार नोंदवायचा असेल तर नाव आणि रक्कम सांगा.',
    lookup:'ग्राहकाचे नाव सांगा, मी त्याची बाकी बघतो.',
    clarification:'मला एकापेक्षा जास्त रक्कम किंवा काम ऐकू आले. एकच रक्कम सांगा आणि उधार आहे की पेमेंट ते स्पष्ट करा.'
  },
  ta:{
    greeting:'வணக்கம் பாஸ்! நான் தயார். இன்று கடைக்கு என்ன செய்ய வேண்டும்?',
    wellbeing:'நான் நன்றாக இருக்கிறேன், பாஸ்! கடைக்கு நான் தயார். இன்று வியாபாரம் எப்படி இருக்கிறது?',
    busy:'மிக நல்லது! வியாபாரம் இப்படியே வளரட்டும். இன்றைய வசூலைப் பார்க்கவா?',
    slow:'மெதுவான நாட்களும் வரும், பாஸ். இன்றைய வசூலைப் பார்க்கலாம் அல்லது பழைய வாடிக்கையாளரை மீண்டும் அழைக்கும் சிறிய ஆஃபரை யோசிக்கலாம்.',
    tired:'நிதானமாக இருங்கள், பாஸ். கடையின் கணக்கை நான் பார்த்துக்கொள்கிறேன்.',
    thanks:'பரவாயில்லை, பாஸ். நான் கடைக்காக இருக்கிறேன்.',
    praise:'நன்றி பாஸ்! அடுத்து என்ன பார்க்க வேண்டும்?',
    farewell:'இனிய இரவு, பாஸ்! அனைத்து கணக்குகளும் பாதுகாப்பாக உள்ளன.',
    identity:'நான் பஹி, பாஸ் — உங்கள் கடையின் ஸ்மார்ட் உதவியாளர்.',
    joke:'கணக்கு ஜிம்முக்கு ஏன் போனது? அதன் பேலன்ஸை சரிசெய்ய வேண்டும்.',
    capability:'நான் கடன் மற்றும் பணம் செலுத்தியதைப் பதிவு செய்யலாம், வாடிக்கையாளர் பாக்கியைச் சொல்லலாம், வசூல் சுருக்கம் தரலாம், நினைவூட்டல் தயார் செய்யலாம், கடை பற்றிய கேள்விகளுக்கு பதில் சொல்லலாம். உங்கள் வார்த்தைகளில் சொல்லுங்கள்.',
    advice:'விரைவாக விற்கும் பொருட்களைப் பாருங்கள், வழக்கமான வாடிக்கையாளர்களைப் பெயரிட்டு வரவேற்கவும், ஒரு பிரபலமான பொருளில் சிறிய பண்டில் முயற்சிக்கவும். இன்றைய வசூலைப் பார்த்து என்ன நடக்கிறது என்று சொல்ல முடியும்.',
    smalltalk:'இங்கேயே இருக்கிறேன் பாஸ்! இன்றைய நிலவரத்தைப் பார்க்கலாமா?',
    general:'உங்கள் கடை, வாடிக்கையாளர், கடன், பணம் செலுத்துதல் மற்றும் வசூலில் நான் சிறந்த உதவி செய்ய முடியும். உங்கள் வார்த்தைகளில் கேளுங்கள்.',
    unknown:'பாஸ், எனக்கு சரியாகப் புரியவில்லை. வாடிக்கையாளர், பணம் செலுத்துதல், இன்றைய வசூல் அல்லது கடை வேலையைப் பற்றிச் சொல்லுங்கள்.',
    management:'வாடிக்கையாளரைச் சேர்க்க அல்லது மாற்ற பிசினஸ் டாஷ்போர்டில் Customers திறக்கவும். கடன் பதிவு செய்ய வேண்டுமானால் பெயரும் தொகையும் சொல்லுங்கள்.',
    lookup:'வாடிக்கையாளர் பெயரைச் சொல்லுங்கள், நான் பாக்கியைப் பார்க்கிறேன்.',
    clarification:'ஒன்றுக்கு மேற்பட்ட தொகை அல்லது செயலைக் கேட்டேன். ஒரே தொகையைச் சொல்லி, கடனா அல்லது பணம் செலுத்தியதா என்பதைத் தெளிவுபடுத்துங்கள்.'
  }
};
const langKey=lang=>Object.hasOwn(languages,lang)?lang:'en';
function copyFor(lang,key){const table=languages[langKey(lang)];return table[key] || languages.en[key] || languages.en.unknown;}
function chosen(text,value,seed=0){
  if(!Array.isArray(value))return value;
  const h=Math.abs([...String(text||'')].reduce((acc,c)=>acc*31+c.codePointAt(0),7)+Number(seed||0));
  return value[h%value.length];
}

function buildPulseHook(lang,book,brief,intentKind){
  const s=book?.state;
  const m=brief?.morning?.sections;
  if(!s)return {hook:'',offer:null,followUps:[]};
  const overdue=m?.overdueCustomers?.overdueCount ?? s.overdueCount ?? 0;
  const lowCount=m?.stockWarnings?.lowStockCount ?? 0;
  const todayColl=s.todayCollections ?? 0;
  const isHi=lang==='hi',isEn=lang==='en';
  if(lang!=='en' && lang!=='hinglish' && lang!=='hi')return {hook:'',offer:null,followUps:[]};
  if(intentKind==='farewell'){
    const msg=isEn
      ? `Today wrapped with ${formatInr(todayColl)} collected and ${formatInr(s.total)} total receivables tracked safely.`
      : isHi
        ? `आज कुल ${formatInr(todayColl)} वसूली दर्ज हुई और ${formatInr(s.total)} बकाया सुरक्षित रिकॉर्ड में है।`
        : `Aaj ${formatInr(todayColl)} jama hue aur kul ${formatInr(s.total)} udhaar records mein safe hain.`;
    return {hook:msg,offer:null,followUps:[]};
  }
  if(overdue>0 && ['greeting','wellbeing','slow','advice'].includes(intentKind)){
    const msg=isEn
      ? `Quick heads-up: ${overdue} account${overdue===1?'':'s'} ${overdue===1?'is':'are'} overdue right now${lowCount?` and ${lowCount} stock item${lowCount===1?'':'s'} ${lowCount===1?'is':'are'} low`:''} — want me to pull them up?`
      : isHi
        ? `एक ज़रूरी अपडेट: अभी ${overdue} खाते ओवरड्यू हैं${lowCount?` और ${lowCount} स्टॉक आइटम कम हैं`:''} — क्या मैं उन्हें खोलकर दिखाऊँ?`
        : `Ek quick heads-up: abhi ${overdue} accounts overdue hain${lowCount?` aur ${lowCount} stock items kam hain`:''} — nikal kar dikhaun kya?`;
    return {
      hook:msg,
      offer:{kind:'business',question:isEn?'Which customers are overdue?':'Kaunse customers overdue hain?',lang},
      followUps:isEn?['Which customers are overdue?','Give me today’s complete business update']:['Kaunse customers overdue hain?','Aaj ka complete business update do']
    };
  }
  if(lowCount>0 && ['greeting','wellbeing','slow'].includes(intentKind)){
    const topLow=m?.stockWarnings?.items?.[0];
    const msg=isEn
      ? `${lowCount} inventory item${lowCount===1?' is':'s are'} running low${topLow?` (${topLow.name} at ${topLow.onHand} ${topLow.unit})`:''} — shall we check stock?`
      : isHi
        ? `${lowCount} आइटम का स्टॉक कम हो रहा है${topLow?` (${topLow.name}: ${topLow.onHand} ${topLow.unit})`:''} — स्टॉक दिखाऊँ?`
        : `${lowCount} items ka stock kam ho raha hai${topLow?` (${topLow.name} sirf ${topLow.onHand} ${topLow.unit} bacha hai)`:''} — stock report dikhaun?`;
    return {
      hook:msg,
      offer:{kind:'business',question:isEn?'Which stock is running low?':'Kaunsa stock jaldi khatam hone wala hai?',lang},
      followUps:isEn?['Which stock is running low?','How much profit this month?']:['Kaunsa stock jaldi khatam hone wala hai?','Is mahine kitna profit hua?']
    };
  }
  if(['busy','slow','smalltalk'].includes(intentKind)){
    return {
      hook:'',
      offer:{kind:'read',intent:'collections',lang},
      followUps:isEn?['Show today’s collection.','How is my business doing?']:['Aaj kitna paisa aaya?','Mera business kaisa chal raha hai?']
    };
  }
  return {hook:'',offer:null,followUps:[]};
}

export function conversationalTurn(route,options={}){
  const text=options.text || '',lang=options.lang || route.lang || 'en',seed=options.seed || 0;
  const book=options.book || null,brief=options.brief || null;
  if(route.intent===Intent.SHOP_ASSISTANCE && route.topic==='navigate' && route.targetPage){
    const table=navNames[langKey(lang)] || navNames.en;
    const label=table[route.targetPage] || navNames.en[route.targetPage] || route.targetPage;
    const reply=lang==='hi'
      ? `बिल्कुल बॉस — नीचे बटन दबाकर तुरंत ${label} खोल सकते हैं।`
      : lang==='hinglish'
        ? `Bilkul boss — neeche tap karke turant ${label} khol sakte hain.`
        : `Right away, boss — here is direct access to ${label}.`;
    return {reply,openPage:{id:route.targetPage,label},offer:null,followUps:[]};
  }
  if(route.intent===Intent.GREETING){
    const base=chosen(text,copyFor(lang,route.wellbeing?'wellbeing':'greeting'),seed);
    const pulse=buildPulseHook(lang,book,brief,route.wellbeing?'wellbeing':'greeting');
    const isMorning=istHour(options.now)<12,isEvening=istHour(options.now)>=17;
    let lead=base;
    if(!route.wellbeing && lang==='en' && /\bgood morning\b/i.test(text) && !isMorning)lead='Hello, boss! Ready whenever you are at the counter.';
    else if(!route.wellbeing && lang==='en' && isEvening && /^hello|^hi/i.test(text))lead='Good evening, boss! Counter is steady and ready for the wrap-up.';
    return {reply:pulse.hook?`${lead} ${pulse.hook}`:lead,offer:pulse.offer,followUps:pulse.followUps};
  }
  if(route.intent===Intent.CASUAL_CONVERSATION){
    const topic=route.topic || (wellbeing.test(text)?'wellbeing':tired.test(text)?'tired':busy.test(text)?'busy':slow.test(text)?'slow':thanks.test(text)?'thanks':joke.test(text)?'joke':'unknown');
    const base=chosen(text,copyFor(lang,topic),seed);
    const pulse=buildPulseHook(lang,book,brief,topic);
    if(topic==='farewell')return {reply:pulse.hook?`${base} ${pulse.hook}`:base,offer:null,followUps:[]};
    if(['busy'].includes(topic))return {reply:base,offer:pulse.offer,followUps:pulse.followUps};
    return {reply:pulse.hook && !base.includes('?')?`${base} ${pulse.hook}`:base,offer:pulse.offer,followUps:pulse.followUps};
  }
  if(route.intent===Intent.SHOP_ASSISTANCE){
    const key=route.topic==='capability'?'capability':route.topic==='advice'?'advice':'general';
    const base=chosen(text,copyFor(lang,key),seed);
    const pulse=buildPulseHook(lang,book,brief,key);
    return {reply:pulse.hook && key==='advice'?`${base} ${pulse.hook}`:base,offer:pulse.offer,followUps:pulse.followUps};
  }
  if(route.intent===Intent.GENERAL_QUESTION){
    const key=route.topic==='identity'?'identity':'general';
    return {reply:chosen(text,copyFor(lang,key),seed),offer:null,followUps:lang==='en'?['How is my business doing?','Give me today’s complete business update']:['Mera business kaisa chal raha hai?','Aaj ka complete business update do']};
  }
  if(route.intent===Intent.CUSTOMER_MANAGEMENT)return {reply:copyFor(lang,'management'),offer:null,followUps:[]};
  if(route.intent===Intent.CUSTOMER_LOOKUP)return {reply:copyFor(lang,'lookup'),offer:null,followUps:[]};
  if(route.intent===Intent.CLARIFICATION)return {reply:copyFor(lang,'clarification'),offer:null,followUps:[]};
  return {reply:copyFor(lang,'unknown'),offer:null,followUps:[]};
}

export function replyFor(route,options={}){
  return conversationalTurn(route,options).reply;
}
