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

const greeting=/(?:^|[\s,])(?:hello|hi|hey|namaste|namaskar|namaskaram|sat\s*sri\s*akal|assalam|salaam|good\s+(?:morning|afternoon|evening)|नमस्ते|नमस्कार|ਸਤ\s*ਸ੍ਰੀ\s*ਅਕਾਲ|வணக்கம்)(?=$|[\s,.!])/iu;
const wellbeing=/(?:how\s+are\s+you|how'?s\s+it\s+going|kaise\s+ho|kaise\s+hain|kaisa\s+hai|kya\s+haal|\u0915\u0948\u0938\u0947\s+\u0939\u094B|\u0915\u0948\u0938\u0947\s+\u0939\u0948\u0902|\u0915\u094D\u092F\u093E\s+\u0939\u093E\u0932|ਕਿਵੇਂ\s+ਹੋ|कसे\s+आहात|எப்படி\s+இருக்கிறீர்கள்|eppadi\s+irukeenga)/iu;
const thanks=/(?:^|[\s,])(?:thank\s+you|thanks|dhanyavaad|dhanyawad|shukriya|ਧੰਨਵਾਦ|धन्यवाद|आभार|நன்றி|nandri)(?=$|[\s,.!])/iu;
const joke=/(?:tell\s+(?:me\s+)?a\s+joke|joke\s+sunao|koi\s+joke|hasao|चुटकुला|जोक|ਹਾਸਾ|ਜੋਕ|विनोद|நகைச்சுவை|ஜோக்|joke)/iu;
const capability=/(?:what\s+can\s+you\s+do|what\s+do\s+you\s+do|your\s+features|tum\s+kya\s+kar\s+sakte|kya\s+kaam\s+kar|तुम\s+क्या\s+कर\s+सकते|ਤੁਸੀਂ\s+ਕੀ\s+ਕਰ|तुम्ही\s+काय\s+कर|என்ன\s+செய்ய\s+முடியும்)/iu;
const tired=/(?:i(?:'m| am)\s+(?:very\s+)?tired|thak\s+gay|थक\s+गय|ਥੱਕ\s+ਗਇ|थकलो|களைப்பா|tired)/iu;
const busy=/(?:very\s+busy|it(?:'s|\s+has)\s+been\s+busy|bahut\s+busy|kaam\s+bahut|काम\s+बहुत|ਬਹੁਤ\s+ਕੰਮ|खूप\s+काम|மிகவும்\s+பிஸி|busy\s+day)/iu;
const slow=/(?:business\s+(?:is\s+)?(?:very\s+)?slow|sales\s+(?:are\s+|is\s+)?slow|dheema|mandi|धंधा\s+धीमा|बिक्री\s+कम|ਕਾਰੋਬਾਰ\s+ਧੀਮਾ|धंदा\s+मंद|வியாபாரம்\s+மந்தமா|slow\s+today)/iu;
const advice=/(?:increase\s+sales|more\s+customers|grow\s+(?:the\s+)?business|improve\s+sales|sales\s+badha|dhanda\s+badha|बिक्री\s+बढ़|धंधा\s+बढ़|ਵਿਕਰੀ\s+ਵਧਾ|ਕਾਰੋਬਾਰ\s+ਵਧਾ|विक्री\s+वाढ|விற்பனை\s+அதிகரிக்க)/iu;
const mood=/(?:business\s+is\s+(?:good|great|fine)|it(?:'s|\s+is)\s+(?:good|great|fine)|accha\s+chal|अच्छा\s+चल|ਵਧੀਆ\s+ਚਲ|छान\s+चाल|நல்லா\s+போகுது)/iu;
const assistantQuestion=/(?:who\s+are\s+you|what\s+are\s+you|your\s+name|what(?:'s|\s+is)\s+your\s+name|how\s+do\s+you\s+work|how\s+can\s+you\s+help|what\s+is\s+a\s+ledger|what\s+is\s+udhaar|explain\s+(?:a\s+)?(?:ledger|credit|balance|collection))/iu;

const paymentAction=/(?:paid|payment|repaid|collected|जमा|दिए|दिया|दिये|ਜਮ੍ਹਾ|ਦਿੱਤੇ|दिले|मिळाले|கொடுத்தார்|கட்டினார்|kattinaar|koduthaar|kattin|diye|diya|dile|aale|mile)/iu;
const creditAction=/(?:credit|udhaar|udhar|उधार|ਉਧਾਰ|कर्ज|கடன்|likh|likho|likh\s+do|likha|लिख|ਲਿਖ|लिहा|எழுது|ezhuthu|write|put|charge)/iu;
const entryAction=/(?:entry|transaction|post\s+it|record\s+(?:it|this)|एंट्री|ਲਿਖਾਈ|नोंद|பதிவு)/iu;
const balanceAction=/(?:balance|outstanding|owes?|owe|due|baaki|baki|udhaar|udhar|hisaab|hisab|khata|khate|बाकी|उधार|हिसाब|खाता|ਬਾਕੀ|ਉਧਾਰ|ਹਿਸਾਬ|ਖਾਤਾ|बाकी|उधार|हिशोब|खाते|பாக்கி|கடன்|கணக்கு)/iu;
const reportAction=/(?:collected|collection|collections|how\s+much\s+(?:money\s+)?did\s+i\s+collect|vasooli|paisa\s+aaya|paise\s+aaye|jama\s+hua|cash\s+sales|bikri|summary|din\s+ka\s+hisaab|aaj\s+ka\s+hisaab|वसूली|पैसा\s+आया|पैसे\s+आए|जमा\s+हुआ|बिक्री|सारांश|दिन\s+का\s+हिसाब|ਵਸੂਲੀ|ਪੈਸੇ\s+ਆਏ|ਵਿਕਰੀ|ਸਾਰਾਂਸ਼|வசூல்|பணம்\s+வந்தது|விற்பனை|சுருக்கம்)/iu;
const businessIntelligenceAction=/(?:(?:complete|full|poora|pura|morning|subah\s+ka|daily)\s+(?:business\s+|shop\s+)?(?:update|briefing|brief|haal)|morning\s+intelligence|(?:mera|hamara|apna|my|the)?\s*(?:business|shop|dhanda|karobar|vyapar|dukaan)\s+(?:kaisa\s+chal\s+raha|kaisa\s+hai|ka\s+haal|health|status)|how\s+(?:is|are)\s+(?:my|the)\s+(?:business|shop)(?:\s+(?:doing|going))?|\b(?:profit|munafa|fayda|kamai|pnl|p&l|kharcha|kharch|expense|expenses|cash\s*flow|cashflow|overdue|reorder|low\s+stock|out\s+of\s+stock)\b|sabse\s+(?:zyada|jada)\s+bikne|best\s+selling|top\s+selling|top\s+product|stock\s+(?:khatam|jaldi|alert|warning)|maal\s+khatam|लाभ|मुनाफा|नफा|फायदा|प्रॉफिट|खर्च|खर्चा|ओवरड्यू|स्टॉक\s*(?:खत्म|चेतावनी|कम)|कम\s+स्टॉक|बिज़नेस\s+कैसा|धंधा\s+कैसा|पूरा\s+(?:बिज़नेस\s+)?अपडेट|सुबह\s+का\s+अपडेट|அதிகம்\s+விற்கும்|ஸ்டாக்\s+குறைவு|செலவு)/iu;
const managementAction=/(?:add|create|new|delete|remove|edit|update|customer|account|grahak|khata|ग्राहक|खाता|ਗਾਹਕ|ਖਾਤਾ|ग्राहक|खाते|வாடிக்கையாளர்|கணக்கு)/iu;
const manageVerb=/(?:add|create|new|delete|remove|edit|update|जोड़|नया|हटा|बदल|ਜੋੜ|ਨਵਾਂ|ਹਟਾ|ਬਦਲ|जोड|नवीन|काढ|बदल|சேர்|புதிய|நீக்க|திருத்த)/iu;
const lookupAction=/(?:^|[\s,])(?:show|find|search|open|lookup|dikhao|dikha|batao|बताओ|दिखाओ|ਦੱਸ|ਦਿਖਾ|दाखव|दाखवा|காட்டு|தேடு)(?=$|[\s,.!])/iu;
const question=/(?:\?|¿|(?:^|\s)(?:what|why|how|when|where|who|which|can|could|would|should|is|are|do|does|kya|kyun|kyon|kaise|kab|kis|kaun|kitna|kitne|kitni|क्या|क्यों|कैसे|कब|किस|कौन|कितना|कितने|ਕੀ|ਕਿਉਂ|ਕਿਵੇਂ|ਕਦੋਂ|ਕਿਸ|ਕੌਣ|ਕਿੰਨਾ|काय|का|कसे|कधी|कोण|किती|என்ன|ஏன்|எப்படி|எப்போது|யார்|எவ்வளவு)(?:\s|$))/iu;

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
const otherPeriod=/(?:\b(?:last|this|next|previous)\s+(?:week|month|year|quarter)|\b(?:weekly|monthly|yearly|quarterly)\b|पिछले\s+(?:हफ्ते|महीने|साल)|इस\s+(?:हफ्ते|महीने|साल)|गेल्या\s+(?:आठवड्या|महिन्याच्या)|ਪਿਛਲੇ\s+(?:ਹਫ਼ਤੇ|ਮਹੀਨੇ|ਸਾਲ)|கடந்த\s+(?:வாரம்|மாதம்|ஆண்டு))/iu;
export function classifyIntent(text,context={}){
  const original=String(text || '').trim();
  if(!original)return {intent:Intent.UNKNOWN,financial:false,confidence:1,reason:'empty'};
  const norm=context.normalized || normalize(original),customerName=knownCustomer(norm,context.customers,context.aliases);
  const numbers=scanNumbers(norm.split(' ').filter(Boolean)),moneyAmbiguous=unclearMoney(original) || numbers.length>1;
  const questionCue=question.test(original) || question.test(norm);
  const payment=paymentAction.test(norm),credit=creditAction.test(norm),entry=entryAction.test(norm),financialVerb=payment || credit || entry;
  if(manageVerb.test(norm) && managementAction.test(norm) && /\b(?:customer|account|grahak|khata|ग्राहक|खाता|ਗਾਹਕ|ਖਾਤਾ|ग्राहक|खाते|வாடிக்கையாளர்|கணக்கு|customers)\b/iu.test(norm))
    return {intent:Intent.CUSTOMER_MANAGEMENT,financial:false,confidence:.92,customerName};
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
  if(joke.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.96,topic:'joke'};
  if(thanks.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.96,topic:'thanks'};
  if(capability.test(original))return {intent:Intent.SHOP_ASSISTANCE,financial:false,confidence:.95,topic:'capability'};
  if(advice.test(original))return {intent:Intent.SHOP_ASSISTANCE,financial:false,confidence:.9,topic:'advice'};
  if(tired.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.94,topic:'tired'};
  if(slow.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.92,topic:'slow'};
  if(busy.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.92,topic:'busy'};
  if(wellbeing.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.94,topic:'wellbeing'};
  if(mood.test(original))return {intent:Intent.CASUAL_CONVERSATION,financial:false,confidence:.85,topic:'busy'};
  if(questionCue && assistantQuestion.test(original))return {intent:Intent.GENERAL_QUESTION,financial:false,confidence:.78};
  return {intent:Intent.UNKNOWN,financial:false,confidence:.5};
}

const languages={
  en:{
    greeting:'Hello, boss! I am ready. What are we doing for the shop today?',
    wellbeing:'I\'m doing great, boss! Ready to help you with the shop. How\'s business today?',
    busy:'That\'s great! Hope business keeps growing. Want me to check today\'s collection?',
    slow:'Slow days happen, boss. We can look at today\'s collection or plan a small offer that brings regulars back.',
    tired:'Take it easy, boss. I\'ll help you keep track of the shop.',
    thanks:'Anytime, boss. I am here for the shop.',
    joke:'Why did the ledger go to the gym? It wanted to improve its balance.',
    capability:'I can record credit and payments, check customer balances, summarize collections, prepare reminders, and answer questions about the shop. Speak naturally, in your own words.',
    advice:'Start with the fast-moving items customers ask for, greet regulars by name, and try a small bundle around one popular product. I can check today\'s collection to see what is moving.',
    general:'I can help best with your shop, customers, credit, payments, and collections. Ask me in your own words.',
    unknown:'I didn\'t quite catch that, boss. Ask me about a customer, a payment, today\'s collection, or say what you need for the shop.',
    management:'You can add or edit customers from Customers in the business dashboard. If you want a credit entry, tell me the name and amount.',
    lookup:'I can look up a balance when you give me the customer name.',
    clarification:'I heard more than one possible amount or action. Please tell me the single amount and whether it is credit or a payment.'
  },
  hinglish:{
    greeting:'Namaste boss! Main taiyaar hoon. Aaj dukaan ke liye kya karna hai?',
    wellbeing:'Main bilkul badhiya hoon, boss! Dukaan ke liye main taiyaar hoon. Aaj business kaisa chal raha hai?',
    busy:'Bahut badhiya! Dhanda aise hi badhta rahe. Aaj ki collection check karun?',
    slow:'Dheere din bhi hote hain, boss. Aaj ki collection dekhte hain ya ek chhota offer sochein jo purane customer ko wapas laaye.',
    tired:'Aaram se, boss. Dukaan ka hisaab main sambhalta hoon.',
    thanks:'Koi baat nahi, boss. Main dukaan ke liye hoon.',
    joke:'Hisaab gym kyun gaya? Kyunki uska balance sudharna tha.',
    capability:'Main udhaar aur payment likh sakta hoon, customer ka balance bata sakta hoon, collection ka summary de sakta hoon, reminder taiyaar kar sakta hoon, aur dukaan ke sawaalon ka jawab de sakta hoon. Aap apne shabdon mein boliye.',
    advice:'Tez chalne wale items par dhyan dein, regular customers ko naam se bulayein, aur ek popular product par chhota bundle try karein. Aaj ki collection dekhkar bata sakta hoon kya chal raha hai.',
    general:'Main aapki dukaan, customer, udhaar, payment aur collection mein sabse achhi madad kar sakta hoon. Apne shabdon mein poochhiye.',
    unknown:'Boss, main theek se samajh nahi paaya. Customer, payment, aaj ki collection, ya dukaan ka jo kaam hai, uske baare mein boliye.',
    management:'Customer add ya edit karne ke liye business dashboard mein Customers kholein. Udhaar likhna hai to naam aur rakam bata dijiye.',
    lookup:'Customer ka naam batayein, main uska balance dekh loonga.',
    clarification:'Mujhe ek se zyada rakam ya kaam sunai diye. Ek hi rakam batayein aur saaf karein ki udhaar hai ya payment.'
  },
  hi:{
    greeting:'नमस्ते बॉस! मैं तैयार हूँ। आज दुकान के लिए क्या करना है?',
    wellbeing:'मैं बिल्कुल ठीक हूँ, बॉस! दुकान के लिए मैं तैयार हूँ। आज धंधा कैसा चल रहा है?',
    busy:'बहुत अच्छा! धंधा ऐसे ही बढ़ता रहे। आज की वसूली देखूँ?',
    slow:'धीमे दिन भी आते हैं, बॉस। आज की वसूली देखते हैं या एक छोटा ऑफर सोचें जो पुराने ग्राहक को वापस लाए।',
    tired:'आराम कीजिए, बॉस। दुकान का हिसाब मैं संभालता हूँ।',
    thanks:'कोई बात नहीं, बॉस। मैं दुकान के लिए हूँ।',
    joke:'हिसाब जिम क्यों गया? क्योंकि उसका बैलेंस सुधारना था।',
    capability:'मैं उधार और भुगतान दर्ज कर सकता हूँ, ग्राहक का बकाया बता सकता हूँ, वसूली का सारांश दे सकता हूँ, याद दिलाने की तैयारी कर सकता हूँ, और दुकान से जुड़े सवालों का जवाब दे सकता हूँ। अपनी बात सामान्य भाषा में कहिए।',
    advice:'तेज़ बिकने वाले सामान पर ध्यान दें, नियमित ग्राहकों को नाम से बुलाएँ, और एक लोकप्रिय सामान पर छोटा बंडल आज़माएँ। आज की वसूली देखकर बता सकता हूँ कि क्या चल रहा है।',
    general:'मैं आपकी दुकान, ग्राहक, उधार, भुगतान और वसूली में सबसे अच्छी मदद कर सकता हूँ। अपने शब्दों में पूछिए।',
    unknown:'बॉस, मैं ठीक से समझ नहीं पाया। ग्राहक, भुगतान, आज की वसूली, या दुकान के किसी काम के बारे में बताइए।',
    management:'ग्राहक जोड़ने या बदलने के लिए बिज़नेस डैशबोर्ड में Customers खोलिए। उधार दर्ज करना है तो नाम और रकम बता दीजिए।',
    lookup:'ग्राहक का नाम बताइए, मैं उसका बकाया देख लूँगा।',
    clarification:'मुझे एक से ज़्यादा रकम या काम सुनाई दिए। एक ही रकम बताइए और साफ़ कीजिए कि उधार है या भुगतान।'
  },
  pa:{
    greeting:'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਬੌਸ! ਮੈਂ ਤਿਆਰ ਹਾਂ। ਅੱਜ ਦੁਕਾਨ ਲਈ ਕੀ ਕਰਨਾ ਹੈ?',
    wellbeing:'ਮੈਂ ਬਿਲਕੁਲ ਠੀਕ ਹਾਂ, ਬੌਸ! ਦੁਕਾਨ ਲਈ ਮੈਂ ਤਿਆਰ ਹਾਂ। ਅੱਜ ਕਾਰੋਬਾਰ ਕਿਵੇਂ ਚੱਲ ਰਿਹਾ ਹੈ?',
    busy:'ਬਹੁਤ ਵਧੀਆ! ਕਾਰੋਬਾਰ ਇੰਝ ਹੀ ਵਧਦਾ ਰਹੇ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖਾਂ?',
    slow:'ਧੀਮੇ ਦਿਨ ਵੀ ਆਉਂਦੇ ਹਨ, ਬੌਸ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖੀਏ ਜਾਂ ਛੋਟਾ ਆਫਰ ਸੋਚੀਏ ਜੋ ਪੁਰਾਣੇ ਗਾਹਕ ਨੂੰ ਵਾਪਸ ਲਿਆਵੇ।',
    tired:'ਆਰਾਮ ਕਰੋ, ਬੌਸ। ਦੁਕਾਨ ਦਾ ਹਿਸਾਬ ਮੈਂ ਸੰਭਾਲਦਾ ਹਾਂ।',
    thanks:'ਕੋਈ ਗੱਲ ਨਹੀਂ, ਬੌਸ। ਮੈਂ ਦੁਕਾਨ ਲਈ ਹਾਂ।',
    joke:'ਹਿਸਾਬ ਜਿਮ ਕਿਉਂ ਗਿਆ? ਕਿਉਂਕਿ ਉਸਦਾ ਬੈਲੰਸ ਸੁਧਾਰਨਾ ਸੀ।',
    capability:'ਮੈਂ ਉਧਾਰ ਅਤੇ ਭੁਗਤਾਨ ਦਰਜ ਕਰ ਸਕਦਾ ਹਾਂ, ਗਾਹਕ ਦਾ ਬਾਕੀ ਬਤਾ ਸਕਦਾ ਹਾਂ, ਵਸੂਲੀ ਦਾ ਸਾਰ ਦੇ ਸਕਦਾ ਹਾਂ, ਯਾਦ ਦਿਲਾਉਣ ਦੀ ਤਿਆਰੀ ਕਰ ਸਕਦਾ ਹਾਂ, ਅਤੇ ਦੁਕਾਨ ਦੇ ਸਵਾਲਾਂ ਦਾ ਜਵਾਬ ਦੇ ਸਕਦਾ ਹਾਂ। ਆਪਣੀ ਗੱਲ ਆਮ ਬੋਲੀ ਵਿੱਚ ਕਹੋ।',
    advice:'ਤੇਜ਼ ਵਿਕਣ ਵਾਲੇ ਸਾਮਾਨ ਵੱਲ ਧਿਆਨ ਦਿਓ, ਨਿਯਮਿਤ ਗਾਹਕਾਂ ਨੂੰ ਨਾਮ ਨਾਲ ਬੁਲਾਓ, ਅਤੇ ਇੱਕ ਪ੍ਰਸਿੱਧ ਸਾਮਾਨ ਉੱਤੇ ਛੋਟਾ ਬੰਡਲ ਅਜ਼ਮਾਓ। ਅੱਜ ਦੀ ਵਸੂਲੀ ਦੇਖ ਕੇ ਦੱਸ ਸਕਦਾ ਹਾਂ ਕਿ ਕੀ ਚੱਲ ਰਿਹਾ ਹੈ।',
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
    joke:'खाते जिमला का गेले? कारण त्याची बॅलन्स सुधारायची होती.',
    capability:'मी उधार आणि पेमेंट नोंदवू शकतो, ग्राहकाची बाकी सांगू शकतो, वसुलीचा सारांश देऊ शकतो, आठवण तयार करू शकतो, आणि दुकानाच्या प्रश्नांची उत्तरे देऊ शकतो. तुमच्या शब्दांत सांगा.',
    advice:'वेगाने विकणारे साहित्य पाहा, नियमित ग्राहकांना नावाने हाक मारा, आणि एका लोकप्रिय वस्तूवर छोटा बंडल वापरून पाहा. आजची वसुली बघून काय चालले आहे ते सांगू शकतो.',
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
    joke:'கணக்கு ஜிம்முக்கு ஏன் போனது? அதன் பேலன்ஸை சரிசெய்ய வேண்டும்.',
    capability:'நான் கடன் மற்றும் பணம் செலுத்தியதைப் பதிவு செய்யலாம், வாடிக்கையாளர் பாக்கியைச் சொல்லலாம், வசூல் சுருக்கம் தரலாம், நினைவூட்டல் தயார் செய்யலாம், கடை பற்றிய கேள்விகளுக்கு பதில் சொல்லலாம். உங்கள் வார்த்தைகளில் சொல்லுங்கள்.',
    advice:'விரைவாக விற்கும் பொருட்களைப் பாருங்கள், வழக்கமான வாடிக்கையாளர்களைப் பெயரிட்டு வரவேற்கவும், ஒரு பிரபலமான பொருளில் சிறிய பண்டில் முயற்சிக்கவும். இன்றைய வசூலைப் பார்த்து என்ன நடக்கிறது என்று சொல்ல முடியும்.',
    general:'உங்கள் கடை, வாடிக்கையாளர், கடன், பணம் செலுத்துதல் மற்றும் வசூலில் நான் சிறந்த உதவி செய்ய முடியும். உங்கள் வார்த்தைகளில் கேளுங்கள்.',
    unknown:'பாஸ், எனக்கு சரியாகப் புரியவில்லை. வாடிக்கையாளர், பணம் செலுத்துதல், இன்றைய வசூல் அல்லது கடை வேலையைப் பற்றிச் சொல்லுங்கள்.',
    management:'வாடிக்கையாளரைச் சேர்க்க அல்லது மாற்ற பிசினஸ் டாஷ்போர்டில் Customers திறக்கவும். கடன் பதிவு செய்ய வேண்டுமானால் பெயரும் தொகையும் சொல்லுங்கள்.',
    lookup:'வாடிக்கையாளர் பெயரைச் சொல்லுங்கள், நான் பாக்கியைப் பார்க்கிறேன்.',
    clarification:'ஒன்றுக்கு மேற்பட்ட தொகை அல்லது செயலைக் கேட்டேன். ஒரே தொகையைச் சொல்லி, கடனா அல்லது பணம் செலுத்தியதா என்பதைத் தெளிவுபடுத்துங்கள்.'
  }
};
const langKey=lang=>Object.hasOwn(languages,lang)?lang:'en';
function copyFor(lang,key){const table=languages[langKey(lang)];return table[key] || languages.en[key] || languages.en.unknown;}
function chosen(text,value){if(Array.isArray(value))return value[Math.abs([...text].reduce((h,c)=>h*31+c.codePointAt(0),7))%value.length];return value;}
export function replyFor(route,options={}){
  const text=options.text || '',lang=options.lang || route.lang || 'en';
  if(route.intent===Intent.GREETING)return chosen(text,copyFor(lang,route.wellbeing?'wellbeing':'greeting'));
  if(route.intent===Intent.CASUAL_CONVERSATION){
    const topic=route.topic || (wellbeing.test(text)?'wellbeing':tired.test(text)?'tired':busy.test(text)?'busy':slow.test(text)?'slow':thanks.test(text)?'thanks':joke.test(text)?'joke':'unknown');
    return chosen(text,copyFor(lang,topic));
  }
  if(route.intent===Intent.SHOP_ASSISTANCE)return chosen(text,copyFor(lang,route.topic==='capability'?'capability':route.topic==='advice'?'advice':'general'));
  if(route.intent===Intent.GENERAL_QUESTION)return copyFor(lang,'general');
  if(route.intent===Intent.CUSTOMER_MANAGEMENT)return copyFor(lang,'management');
  if(route.intent===Intent.CUSTOMER_LOOKUP)return copyFor(lang,'lookup');
  if(route.intent===Intent.CLARIFICATION)return copyFor(lang,'clarification');
  return copyFor(lang,'unknown');
}
