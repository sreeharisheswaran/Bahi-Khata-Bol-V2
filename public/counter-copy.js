const languages=['hinglish','hi','pa','mr','ta'];
export const languageChoices=[['hinglish','Hinglish'],['hi','हिन्दी'],['pa','ਪੰਜਾਬੀ'],['mr','मराठी'],['ta','தமிழ்'],['en','English']];
const phrases={
  noDraft:['Badalne ke liye koi unsaved entry nahi hai. Darj entry sudharne ke liye transaction ledger kholein.','बदलने के लिए कोई अधूरी एंट्री नहीं है। दर्ज एंट्री सुधारने के लिए लेनदेन बही खोलें।','ਬਦਲਣ ਲਈ ਕੋਈ ਅਧੂਰੀ ਐਂਟਰੀ ਨਹੀਂ ਹੈ। ਦਰਜ ਐਂਟਰੀ ਸੁਧਾਰਨ ਲਈ ਲੈਣ-ਦੇਣ ਬਹੀ ਖੋਲ੍ਹੋ।','बदलण्यासाठी अपूर्ण नोंद नाही. केलेली नोंद सुधारण्यासाठी व्यवहार वही उघडा.','மாற்ற சேமிக்கப்படாத பதிவு இல்லை. சேமித்த பதிவைத் திருத்த பரிவர்த்தனைப் பதிவேட்டைத் திறக்கவும்.'],
  sales:['{day} ki darj cash bikri {amt} hai.','{day} की दर्ज नकद बिक्री {amt} है।','{day} ਦੀ ਦਰਜ ਨਕਦ ਵਿਕਰੀ {amt} ਹੈ।','{day} ची नोंदलेली रोख विक्री {amt} आहे.','{day} அன்று பதிவான ரொக்க விற்பனை {amt}.'],
  calendar:['Kal {name} ko yaad dilana hai. Calendar mein waqt aur alert dekhkar save karein.','कल {name} को याद दिलाना है। कैलेंडर में समय और अलर्ट देखकर सहेजें।','ਕੱਲ੍ਹ {name} ਨੂੰ ਯਾਦ ਦਿਵਾਉਣਾ ਹੈ। ਕੈਲੰਡਰ ਵਿੱਚ ਸਮਾਂ ਤੇ ਅਲਰਟ ਵੇਖ ਕੇ ਸੇਵ ਕਰੋ।','उद्या {name} यांना आठवण करून द्यायची आहे. कॅलेंडरमध्ये वेळ आणि सूचना तपासून जतन करा.','நாளை {name} அவர்களுக்கு நினைவூட்ட வேண்டும். நாள்காட்டியில் நேரத்தையும் அறிவிப்பையும் பார்த்துச் சேமிக்கவும்.'],
  unclearSpeech:['Do alag baatein sunai di. Naam, rakam aur kaam phir batayein.','दो अलग बातें सुनाई दीं। नाम, रकम और काम फिर बताइए।','ਦੋ ਵੱਖ ਗੱਲਾਂ ਸੁਣੀਆਂ। ਨਾਂ, ਰਕਮ ਤੇ ਕੰਮ ਫਿਰ ਦੱਸੋ।','दोन वेगळे अर्थ ऐकू आले. नाव, रक्कम आणि काम पुन्हा सांगा.','இரண்டு விதமாகக் கேட்டது. பெயர், தொகை, செயலை மீண்டும் சொல்லுங்கள்.'],
  advanceAfter:['{name} ki {amt} entry darj hui. Ab {bal} advance hai.','{name} की {amt} की एंट्री दर्ज हुई। अब {bal} अग्रिम है।','{name} ਦੀ {amt} ਦੀ ਐਂਟਰੀ ਦਰਜ ਹੋਈ। ਹੁਣ {bal} ਪੇਸ਼ਗੀ ਹੈ।','{name} यांची {amt} नोंद झाली. आता {bal} आगाऊ आहेत.','{name} கணக்கில் {amt} பதிவானது. இப்போது முன்பணம் {bal}.'],
  undoAdvance:['{name} ki {amt} entry radd hui. Ab {bal} advance hai.','{name} की {amt} की एंट्री रद्द हुई। अब {bal} अग्रिम है।','{name} ਦੀ {amt} ਦੀ ਐਂਟਰੀ ਰੱਦ ਹੋਈ। ਹੁਣ {bal} ਪੇਸ਼ਗੀ ਹੈ।','{name} यांची {amt} नोंद रद्द झाली. आता {bal} आगाऊ आहेत.','{name} கணக்கில் {amt} பதிவு ரத்தானது. இப்போது முன்பணம் {bal}.'],
  name:['Kis customer ke naam?','किस ग्राहक के नाम?','ਕਿਹੜੇ ਗਾਹਕ ਦੇ ਨਾਂ?','कोणत्या ग्राहकाच्या खात्यात?','எந்த வாடிக்கையாளர் கணக்கில்?'],
  customer:['Kaun sa khata? Naam milte-julte hain.','कौन सा खाता? नाम मिलते-जुलते हैं।','ਕਿਹੜਾ ਖਾਤਾ? ਨਾਂ ਮਿਲਦੇ ਹਨ।','कोणते खाते? नावे सारखी आहेत.','எந்தக் கணக்கு? பெயர்கள் ஒரே மாதிரி உள்ளன.'],
  type:['Udhaar likhun ya payment jama karun?','उधार लिखूँ या भुगतान जमा करूँ?','ਉਧਾਰ ਲਿਖਾਂ ਜਾਂ ਭੁਗਤਾਨ ਜਮ੍ਹਾਂ ਕਰਾਂ?','उधार लिहू की पैसे जमा करू?','கடனா, பணம் வரவா?'],
  amount:['Kitni rakam likhun?','कितनी रकम लिखूँ?','ਕਿੰਨੀ ਰਕਮ ਲਿਖਾਂ?','किती रक्कम लिहू?','எவ்வளவு தொகை?'],
  overpay:['{name} ka baaki {bal} hai. Payment ki rakam phir batayein.','{name} का बाकी {bal} है। भुगतान की रकम फिर बताइए।','{name} ਵੱਲ {bal} ਬਾਕੀ ਹਨ। ਰਕਮ ਫਿਰ ਦੱਸੋ।','{name} यांची बाकी {bal} आहे. रक्कम पुन्हा सांगा.','{name} நிலுவை {bal}. செலுத்திய தொகையை மீண்டும் சொல்லுங்கள்.'],
  due:['Kaunsi due date rakhun?','कौन सी देय तारीख रखूँ?','ਕਿਹੜੀ ਮਿਤੀ ਰੱਖਾਂ?','कोणती तारीख ठेवू?','எந்தத் தேதிக்குள் செலுத்த வேண்டும்?'],
  review:['{name}, {amt} {type}. Pakka kar dein?','{name}, {amt} {type}। पक्का कर दें?','{name}, {amt} {type}। ਪੱਕਾ ਕਰੀਏ?','{name}, {amt} {type}. नोंद करू?','{name}, {amt} {type}. உறுதி செய்யலாமா?'],
  newAccount:['Naya khata khulega.','नया खाता खुलेगा।','ਨਵਾਂ ਖਾਤਾ ਖੁੱਲ੍ਹੇਗਾ।','नवीन खाते उघडेल.','புதிய கணக்கு திறக்கப்படும்.'],
  duplicate:['Aisi hi entry abhi hui hai.','ऐसी ही एंट्री अभी हुई है।','ਇਸੇ ਤਰ੍ਹਾਂ ਦੀ ਐਂਟਰੀ ਹੁਣੇ ਹੋਈ ਹੈ।','अशीच नोंद नुकतीच झाली आहे.','இதே போன்ற பதிவு இப்போதுதான் செய்யப்பட்டது.'],
  dueOn:['Chukane ki tareekh {day}.','चुकाने की तारीख {day}।','ਭੁਗਤਾਨ ਦੀ ਮਿਤੀ {day}।','देय तारीख {day}.','செலுத்த வேண்டிய தேதி {day}.'],
  undoReview:['{name} ki {amt} {type} wali entry hataun?','{name} की {amt} {type} वाली एंट्री हटाऊँ?','{name} ਦੀ {amt} {type} ਵਾਲੀ ਐਂਟਰੀ ਹਟਾਵਾਂ?','{name} यांची {amt} {type} नोंद रद्द करू?','{name} கணக்கில் {amt} {type} பதிவை ரத்து செய்யலாமா?'],
  credit:['udhaar','उधार','ਉਧਾਰ','उधार','கடன்'],
  payment:['jama','जमा','ਜਮ੍ਹਾਂ','जमा','வரவு'],
  posted:['{name} ke khate mein {amt} {type}. Ab {bal} baaki hain.','{name} के खाते में {amt} {type}। अब {bal} बाकी हैं।','{name} ਦੇ ਖਾਤੇ ਵਿੱਚ {amt} {type}। ਹੁਣ {bal} ਬਾਕੀ ਹਨ।','{name} यांच्या खात्यात {amt} {type}. आता {bal} बाकी आहेत.','{name} கணக்கில் {amt} {type}. இப்போது நிலுவை {bal}.'],
  undone:['{name} ki {amt} wali entry radd ho gayi. Ab {bal} baaki.','{name} की {amt} वाली एंट्री रद्द हुई। अब {bal} बाकी।','{name} ਦੀ {amt} ਵਾਲੀ ਐਂਟਰੀ ਰੱਦ ਹੋ ਗਈ। ਹੁਣ {bal} ਬਾਕੀ ਹਨ।','{name} यांची {amt} ची नोंद रद्द झाली. आता {bal} बाकी.','{name} கணக்கில் {amt} பதிவு ரத்தானது. நிலுவை {bal}.'],
  local:['Device par save ho gaya. Shop ki pushti baaki hai.','डिवाइस पर सहेजा है। दुकान की पुष्टि बाकी है।','ਡਿਵਾਈਸ ਉੱਤੇ ਸੰਭਾਲਿਆ। ਦੁਕਾਨ ਦੀ ਪੁਸ਼ਟੀ ਬਾਕੀ ਹੈ।','डिव्हाइसवर जतन झाले. दुकानाची पुष्टी बाकी आहे.','சாதனத்தில் சேமித்தேன். கடை உறுதிப்படுத்தக் காத்திருக்கிறது.'],
  conflict:['Device par entry surakshit hai. Outbox mein hisaab milayein.','डिवाइस पर एंट्री सुरक्षित है। आउटबॉक्स में हिसाब मिलाइए।','ਡਿਵਾਈਸ ਉੱਤੇ ਐਂਟਰੀ ਸੁਰੱਖਿਅਤ ਹੈ। ਆਉਟਬਾਕਸ ਵੇਖੋ।','नोंद डिव्हाइसवर सुरक्षित आहे. आउटबॉक्स तपासा.','பதிவு சாதனத்தில் உள்ளது. அனுப்புபெட்டியில் சரிபாருங்கள்.'],
  balance:['{name} ka baaki {bal} hai.','{name} का बाकी {bal} है।','{name} ਵੱਲ {bal} ਬਾਕੀ ਹਨ।','{name} यांची बाकी {bal} आहे.','{name} கணக்கில் நிலுவை {bal}.'],
  advance:['{name} ka advance {amt} hai.','{name} का अग्रिम {amt} है।','{name} ਦਾ ਪੇਸ਼ਗੀ {amt} ਹੈ।','{name} यांचे आगाऊ {amt} आहेत.','{name} முன்பணம் {amt}.'],
  collections:['Aaj {amt} jama hue.','आज {amt} जमा हुए।','ਅੱਜ {amt} ਜਮ੍ਹਾਂ ਹੋਏ।','आज {amt} जमा झाले.','இன்று வரவு {amt}.'],
  accountCollections:['Aaj {name} se {amt} jama hue.','आज {name} से {amt} जमा हुए।','ਅੱਜ {name} ਤੋਂ {amt} ਜਮ੍ਹਾਂ ਹੋਏ।','आज {name} यांच्याकडून {amt} जमा झाले.','இன்று {name} கணக்கில் வரவு {amt}.'],
  datedCollections:['{day} ko {amt} jama hue.','{day} को {amt} जमा हुए।','{day} ਨੂੰ {amt} ਜਮ੍ਹਾਂ ਹੋਏ।','{day} रोजी {amt} जमा झाले.','{day} அன்று வரவு {amt}.'],
  datedDaily:['{day} ko {amt} jama aur {credit} udhaar darj hua.','{day} को {amt} जमा और {credit} उधार दर्ज हुआ।','{day} ਨੂੰ {amt} ਜਮ੍ਹਾਂ ਤੇ {credit} ਉਧਾਰ ਲਿਖਿਆ।','{day} रोजी {amt} जमा आणि {credit} उधार नोंदले.','{day} அன்று வரவு {amt}, பதிவான கடன் {credit}.'],
  outstanding:['Kul {amt} udhaar baaki hai.','कुल {amt} उधार बाकी है।','ਕੁੱਲ {amt} ਉਧਾਰ ਬਾਕੀ ਹੈ।','एकूण {amt} उधार बाकी आहे.','மொத்த கடன் நிலுவை {amt}.'],
  top:['Sabse zyada baaki {name} ka hai, {amt}.','सबसे ज़्यादा बाकी {name} का है, {amt}।','ਸਭ ਤੋਂ ਵੱਧ {name} ਵੱਲ {amt} ਬਾਕੀ ਹਨ।','सर्वाधिक बाकी {name} यांची, {amt}.','அதிக நிலுவை {name} கணக்கில், {amt}.'],
  daily:['Aaj {amt} jama hue aur {credit} udhaar darj hua.','आज {amt} जमा हुए और {credit} उधार दर्ज हुआ।','ਅੱਜ {amt} ਜਮ੍ਹਾਂ ਹੋਏ ਤੇ {credit} ਉਧਾਰ ਲਿਖਿਆ।','आज {amt} जमा आणि {credit} उधार नोंदले.','இன்று வரவு {amt}, பதிவான கடன் {credit}.'],
  history:['{name} ke hisaab mein {n} postings. Closing {bal}.','{name} के हिसाब में {n} रिकॉर्ड हैं। अंतिम शेष {bal}।','{name} ਦੇ ਖਾਤੇ ਵਿੱਚ {n} ਰਿਕਾਰਡ ਹਨ। ਬਕਾਇਆ {bal}।','{name} यांच्या खात्यात {n} नोंदी आहेत. शिल्लक {bal}.','{name} கணக்கில் {n} பதிவுகள். இறுதி இருப்பு {bal}.'],
  matches:['{day} tak {name} ke khate mein is rakam ki {n} jama entries mili.','{day} तक {name} के खाते में इस रकम की {n} जमा प्रविष्टियाँ मिलीं।','{day} ਤੱਕ {name} ਦੇ ਖਾਤੇ ਵਿੱਚ ਇਸ ਰਕਮ ਦੀਆਂ {n} ਜਮ੍ਹਾਂ ਐਂਟਰੀਆਂ ਹਨ।','{day} पर्यंत {name} यांच्या खात्यात या रकमेच्या {n} जमा नोंदी आहेत.','{day} வரை {name} கணக்கில் இந்தத் தொகைக்கு {n} வரவுப் பதிவுகள் உள்ளன.'],
  past:['{day} ko {name} ki net jama {amt}. Milte payment records: {n}.','{day} को {name} की शुद्ध जमा {amt}। मिलते भुगतान रिकॉर्ड {n}।','{day} ਨੂੰ {name} ਦੀ ਕੁੱਲ ਜਮ੍ਹਾਂ {amt}। ਮਿਲਦੇ ਰਿਕਾਰਡ {n}।','{day} ला {name} यांची निव्वळ जमा {amt}. जुळणाऱ्या नोंदी {n}.','{day} அன்று {name} நிகர வரவு {amt}. பொருந்தும் பணப்பதிவுகள் {n}.'],
  reminder:['{name} ke liye reminder taiyaar hai.','{name} के लिए संदेश तैयार है।','{name} ਲਈ ਸੁਨੇਹਾ ਤਿਆਰ ਹੈ।','{name} यांच्यासाठी संदेश तयार आहे.','{name} நினைவூட்டல் தயார்.'],
  morning:['Kal ka closing udhaar {amt} tha.','कल का अंतिम बकाया {amt} था।','ਕੱਲ੍ਹ ਦਾ ਬਕਾਇਆ {amt} ਸੀ।','कालची अखेरची बाकी {amt} होती.','நேற்றைய இறுதி நிலுவை {amt}.'],
  dues:['Aaj {n} khaton mein payment due hai.','आज {n} खातों में भुगतान देय है।','ਅੱਜ {n} ਖਾਤਿਆਂ ਦਾ ਭੁਗਤਾਨ ਬਣਦਾ ਹੈ।','आज {n} खात्यांची देय तारीख आहे.','இன்று {n} கணக்குகளுக்குத் தவணை தேதி.'],
  unknown:['Thoda aur batayein. Entry, payment ya hisaab dekhna hai?','थोड़ा और बताइए। एंट्री, भुगतान या हिसाब देखना है?','ਹੋਰ ਦੱਸੋ। ਐਂਟਰੀ, ਭੁਗਤਾਨ ਜਾਂ ਹਿਸਾਬ ਵੇਖਣਾ ਹੈ?','थोडं आणखी सांगा. नोंद, भरणा की हिशेब पाहायचा आहे?','கொஞ்சம் விளக்குங்கள். பதிவா, பணம் வரவா, கணக்கு பார்க்கவா?'],
  cancel:['Theek hai, rehne dete hain.','ठीक है, रहने देते हैं।','ਠੀਕ ਹੈ, ਰਹਿਣ ਦਿਓ।','ठीक आहे, राहू द्या.','சரி, விட்டுவிடலாம்.'],
  notFound:['Yeh khata nahi mila. Naam phir batayein.','यह खाता नहीं मिला। नाम फिर बताइए।','ਇਹ ਖਾਤਾ ਨਹੀਂ ਮਿਲਿਆ। ਨਾਂ ਫਿਰ ਦੱਸੋ।','हे खाते सापडले नाही. नाव पुन्हा सांगा.','இந்தக் கணக்கு கிடைக்கவில்லை. பெயரை மீண்டும் சொல்லுங்கள்.'],
  oneAccount:['Ek baar mein ek customer ka naam batayein.','एक बार में एक ग्राहक का नाम बताइए।','ਇੱਕ ਵਾਰ ਇੱਕ ਗਾਹਕ ਦਾ ਨਾਂ ਦੱਸੋ।','एका वेळी एकाच ग्राहकाचे नाव सांगा.','ஒரு முறைக்கு ஒரு வாடிக்கையாளர் பெயர் சொல்லுங்கள்.'],
  nothing:['Hataane ke liye koi entry nahi mili.','हटाने के लिए कोई एंट्री नहीं मिली।','ਹਟਾਉਣ ਲਈ ਕੋਈ ਐਂਟਰੀ ਨਹੀਂ ਮਿਲੀ।','रद्द करण्यासाठी नोंद सापडली नाही.','ரத்து செய்யப் பதிவு கிடைக்கவில்லை.'],
  expired:['Purani baat expire ho gayi. Naam aur rakam phir batayein.','पुरानी समीक्षा समाप्त हुई। नाम और रकम फिर बताइए।','ਪੁਰਾਣੀ ਸਮੀਖਿਆ ਮੁੱਕ ਗਈ। ਨਾਂ ਤੇ ਰਕਮ ਫਿਰ ਦੱਸੋ।','जुने पुनरावलोकन संपले. नाव आणि रक्कम पुन्हा सांगा.','முந்தைய கோரிக்கை காலாவதியானது. பெயரும் தொகையும் மீண்டும் சொல்லுங்கள்.'],
  tapConfirm:['Pushti ke liye card par tap karein.','पुष्टि के लिए कार्ड पर दबाइए।','ਪੁਸ਼ਟੀ ਲਈ ਕਾਰਡ ਦਬਾਓ।','पुष्टीसाठी कार्ड दाबा.','உறுதி செய்ய அட்டையைத் தொடுங்கள்.'],
};
const english={
  noDraft:'There is no unsaved entry to change. Open the transaction ledger to correct a recorded entry.',
  sales:'Recorded cash sales for {day} were {amt}.',calendar:'Follow up with {name} tomorrow. Check the time and alert in your calendar, then save.',
  unclearSpeech:'I heard two possibilities. Please repeat the customer, amount and action.',
  advanceAfter:'Recorded {amt} for {name}. The account now has {bal} in advance.',undoAdvance:'Undid {amt} for {name}. The account has {bal} in advance.',
  name:'Which customer?',customer:'Which account did you mean?',type:'Is that credit or a payment?',amount:'How much?',
  overpay:'{name} owes {bal}. What payment should I record?',due:'Which due date?',review:'Record {amt} {type} for {name}?',
  newAccount:'This opens a new account.',duplicate:'There is a recent matching entry.',dueOn:'Due on {day}.',
  undoReview:'Undo the {amt} {type} for {name}?',credit:'credit',payment:'payment',posted:'Recorded {amt} {type} for {name}. Balance {bal}.',
  undone:'Undid {amt} for {name}. Balance {bal}.',local:'Saved on this device. Waiting for the shop to confirm.',
  conflict:'Your entry is safe on this device. Review the conflict in the outbox.',balance:'{name} owes {bal}.',advance:'{name} has {amt} in advance.',
  collections:'Collected {amt} today.',accountCollections:'Collected {amt} from {name} today.',datedCollections:'Collected {amt} on {day}.',
  datedDaily:'On {day}, collections were {amt} and credit was {credit}.',outstanding:'Total outstanding is {amt}.',top:'{name} owes the most, {amt}.',
  daily:'Collected {amt} today and issued {credit} in credit.',history:'{name} has {n} postings. Closing balance {bal}.',
  matches:'Found {n} matching payments for {name} through {day}.',past:'Net payments from {name} on {day} were {amt}. Matching payments {n}.',
  reminder:'Your reminder for {name} is ready to review.',morning:'Yesterday’s closing outstanding was {amt}.',dues:'Payment is due on {n} accounts today.',
  unknown:'Could you say that another way?',cancel:'Okay, cancelled.',notFound:'Which account? I couldn’t find that name.',
  oneAccount:'Please give me one customer at a time.',nothing:'There is no applicable entry to undo.',expired:'That review expired. Please repeat the name and amount.',
  tapConfirm:'Tap the card to confirm.'
};
export function words(key,lang,values={},formal=false) {
  if(lang==='en')return (english[key] || english.unknown).replace(/\{(\w+)\}/g,(_,k)=>values[k] ?? '');
  const i=Math.max(0,languages.indexOf(lang)),template=phrases[key]?.[i] || phrases.unknown[i];
  const prefix=key==='posted' && !formal?['Ho gaya. ','हो गया। ','ਹੋ ਗਿਆ। ','झालं. ','சரி. '][i]:'';
  return prefix+template.replace(/\{(\w+)\}/g,(_,k)=>values[k] ?? '');
}

// Examples only fill the composer. They never submit or create a financial operation.
export function counterGuide(lang,name='Sharma ji') {
  const guides={
    en:['Your shop, in your own words. Say the customer, amount and action.',`${name} credit 500`,'Speak or type an entry.','Check the customer and amount. Change them before confirming.','A verified receipt means recorded. An offline entry stays queued.'],
    hinglish:['Apni bhasha mein bolein. Naam, rakam aur kaam batayein.',`${name} ke naam 500 rupaye udhaar likh do`,'Mic dabayein ya neeche type karein.','Naam aur rakam dekhein. Confirm karne se pehle badal sakte hain.','Server ki rasid par entry darj hai. Offline entry sync ka intezar karegi.'],
    hi:['अपनी भाषा में बोलें। ग्राहक का नाम, रकम और काम बताएं।',`${name} के नाम 500 उधार लिख दो`,'माइक दबाएं या नीचे लिखें।','नाम और रकम जांचें। पुष्टि करने से पहले सुधार सकते हैं।','सर्वर की रसीद मिलने पर एंट्री दर्ज है। ऑफलाइन एंट्री सिंक का इंतजार करेगी।'],
    pa:['ਆਪਣੀ ਭਾਸ਼ਾ ਵਿੱਚ ਬੋਲੋ। ਗਾਹਕ ਦਾ ਨਾਂ, ਰਕਮ ਅਤੇ ਕੰਮ ਦੱਸੋ।',`${name} ਦਾ 500 ਲਿਖ ਦੋ`,'ਮਾਈਕ ਦਬਾਓ ਜਾਂ ਹੇਠਾਂ ਲਿਖੋ।','ਨਾਂ ਅਤੇ ਰਕਮ ਜਾਂਚੋ। ਪੁਸ਼ਟੀ ਤੋਂ ਪਹਿਲਾਂ ਬਦਲ ਸਕਦੇ ਹੋ।','ਸਰਵਰ ਦੀ ਰਸੀਦ ਨਾਲ ਐਂਟਰੀ ਦਰਜ ਹੈ। ਆਫਲਾਈਨ ਐਂਟਰੀ ਸਿੰਕ ਦੀ ਉਡੀਕ ਕਰੇਗੀ।'],
    mr:['आपल्या भाषेत बोला. ग्राहकाचे नाव, रक्कम आणि काम सांगा.',`${name} नावावर 500 लिहा`,'माइक दाबा किंवा खाली लिहा.','नाव आणि रक्कम तपासा. पुष्टी करण्यापूर्वी बदलू शकता.','सर्व्हरची पावती मिळाल्यावर नोंद झाली. ऑफलाइन नोंद सिंकची वाट पाहील.'],
    ta:['உங்கள் மொழியில் பேசுங்கள். வாடிக்கையாளர் பெயர், தொகை, செயலைச் சொல்லுங்கள்.',`${name} 500 எழுது`,'மைக்ரோஃபோனை அழுத்தவும் அல்லது கீழே தட்டச்சு செய்யவும்.','பெயரையும் தொகையையும் சரிபார்க்கவும். உறுதிப்படுத்தும் முன் மாற்றலாம்.','சர்வர் ரசீது வந்தால் பதிவு முடிந்தது. ஆஃப்லைன் பதிவு ஒத்திசைவுக்குக் காத்திருக்கும்.']
  };
  const [intro,example,...steps]=guides[lang] || guides.en;
  return {intro,example,steps};
}
