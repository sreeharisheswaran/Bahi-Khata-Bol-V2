'use strict';

const v = require('./validate');
const { iso, istToday, addDays } = require('./parser');
const { dayOf, summarize } = require('./analytics');
const sync = require('./sync');

const paise = n => Math.round(Number(n || 0) * 100);
const rupees = p => {
  v.check(Number.isSafeInteger(p), 'Total exceeds the supported range.');
  return p / 100;
};
const fmt = n => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(n || 0));
const pctDelta = (curr, prev) => {
  if (!Number.isFinite(prev) || prev <= 0) return null;
  return Math.round(((curr - prev) / prev) * 100);
};

function detectQueryLang(text, preferred = 'hinglish') {
  const s = String(text || '');
  if (/\p{Script=Tamil}/u.test(s)) return 'ta';
  if (/\p{Script=Gurmukhi}/u.test(s)) return 'pa';
  if (/\p{Script=Devanagari}/u.test(s)) {
    return /कडून|लिहा|किती|मिळाले|आले|सांग|यांचा|धंदा|नफा|खर्च|तुम्ही/u.test(s) ? 'mr' : 'hi';
  }
  if (/\b(?:mera|hamara|dhanda|kitna|kitne|kaunse|kaunsa|kaisa|chal|raha|mahine|hua|baaki|udhaar|bikne|khatam|hone|wala|kharcha|munafa|aaj|kal|pichhle|batao|dikhao|do|hain|hai|abhi|sabse|zyada)\b/i.test(s)) {
    return preferred === 'hi' ? 'hinglish' : (['hinglish', 'en'].includes(preferred) ? preferred : 'hinglish');
  }
  if (/\b(?:how|what|which|who|why|show|give|summary|profit|expense|expenses|stock|overdue|sales|collections|outstanding|business|health|morning|briefing|update|trend|trends)\b/i.test(s)) {
    return preferred && preferred !== 'hinglish' ? preferred : 'en';
  }
  return ['hinglish', 'hi', 'en', 'pa', 'mr', 'ta'].includes(preferred) ? preferred : 'hinglish';
}

function periodBounds(period, today) {
  let to = today;
  let from = today;
  if (period === 'yesterday') to = from = addDays(today, -1);
  else if (period === 'previousMonth') {
    to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
    from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
  } else if (period === 'month') {
    from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  } else if (period === 'week' || period === 'previousWeek') {
    from = addDays(today, -((today.getUTCDay() + 6) % 7));
    if (period === 'previousWeek') { to = addDays(from, -1); from = addDays(from, -7); }
  } else if (period === 'all') {
    return { from: null, to: iso(today) };
  }
  return { from: iso(from), to: iso(to) };
}

function commerceRange(events, journal, from, to) {
  let sales = 0n, purchases = 0n, expenses = 0n, saleCost = 0n, writeOff = 0n;
  let saleCount = 0, purchaseCount = 0, expenseCount = 0, outCount = 0;
  const missingCost = [], expenseRows = [], saleRows = [];
  for (const e of events) {
    const day = dayOf(e.ts);
    if ((from && day < from) || day > to) continue;
    const kind = e.data.kind;
    if (kind === 'sale') {
      saleCount++;
      sales += BigInt(paise(e.impact.cashIn));
      saleRows.push(e);
    } else if (kind === 'purchase') {
      purchaseCount++;
      purchases += BigInt(paise(e.impact.cashOut));
    } else if (kind === 'expense') {
      expenseCount++;
      expenses += BigInt(paise(e.impact.cashOut));
      expenseRows.push(e);
    } else if (kind === 'out') {
      outCount++;
    }
    if (kind === 'sale' || kind === 'out') {
      if (e.impact.cost == null) missingCost.push(e.id);
      else if (kind === 'sale') saleCost += BigInt(paise(e.impact.cost));
      else writeOff += BigInt(paise(e.impact.cost));
    }
  }
  let collections = 0n, credit = 0n;
  const collectionRows = [];
  for (const e of journal) {
    const day = dayOf(e.ts);
    if ((from && day < from) || day > to) continue;
    if (e.type === 'payment') {
      collections += BigInt(paise(e.amount));
      collectionRows.push(e);
    } else {
      credit += BigInt(paise(e.amount));
    }
  }
  const profitPaise = missingCost.length ? null : Number(sales - saleCost - writeOff - expenses);
  const cashFlowPaise = Number(sales + collections - purchases - expenses);
  return {
    sales: Number(sales) / 100,
    purchases: Number(purchases) / 100,
    expenses: Number(expenses) / 100,
    saleCost: Number(saleCost) / 100,
    writeOff: Number(writeOff) / 100,
    collections: Number(collections) / 100,
    credit: Number(credit) / 100,
    profit: profitPaise == null ? null : rupees(profitPaise),
    cashFlow: rupees(cashFlowPaise),
    missingCost,
    saleCount,
    purchaseCount,
    expenseCount,
    outCount,
    expenseRows,
    saleRows,
    collectionRows,
  };
}

function aggregateProductSales(products, events, from, to) {
  const byId = new Map(products.map(p => [p.id, p]));
  const stats = new Map();
  let totalSaleEvents = 0;
  for (const e of events) {
    if (e.data.kind !== 'sale') continue;
    const day = dayOf(e.ts);
    if ((from && day < from) || day > to) continue;
    totalSaleEvents++;
    const p = byId.get(e.data.productId);
    const cur = stats.get(e.data.productId) || {
      productId: e.data.productId,
      name: p?.name || 'Product',
      sku: p?.sku || '',
      unit: p?.unit || 'unit',
      onHand: p?.onHand ?? 0,
      threshold: p?.threshold ?? 0,
      low: !!p?.low,
      unitsSold: 0,
      revenuePaise: 0n,
      costPaise: 0n,
      costKnown: true,
      saleCount: 0,
    };
    cur.unitsSold += Number(e.data.quantity || 0);
    cur.revenuePaise += BigInt(paise(e.impact.cashIn));
    if (e.impact.cost == null) cur.costKnown = false;
    else cur.costPaise += BigInt(paise(e.impact.cost));
    cur.saleCount++;
    stats.set(e.data.productId, cur);
  }
  const ranked = [...stats.values()].map(item => {
    const revenue = Number(item.revenuePaise) / 100;
    const cost = item.costKnown ? Number(item.costPaise) / 100 : null;
    const profit = item.costKnown ? Number(item.revenuePaise - item.costPaise) / 100 : null;
    return {
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      unit: item.unit,
      onHand: item.onHand,
      threshold: item.threshold,
      low: item.low,
      unitsSold: item.unitsSold,
      revenue,
      cost,
      profit,
      saleCount: item.saleCount,
    };
  }).sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold || a.name.localeCompare(b.name));

  return { productsCount: products.length, totalSaleEvents, ranked };
}

function detectUnusual(entries, names, from, to) {
  const active = entries.filter(e => !e.voided);
  const flags = [];
  const history = new Map(), last = new Map();
  for (const e of active) {
    const key = [e.customerId, e.type, paise(e.amount)].join('/'), prev = last.get(key), prior = history.get(e.type) || [];
    const day = dayOf(e.ts);
    if ((!from || day >= from) && day <= to) {
      if (prev && e.ts - prev.ts <= 120000) {
        flags.push({
          reference: e.id, customerId: e.customerId, name: names.get(e.customerId), date: day, amount: e.amount,
          kind: 'duplicate',
          detail: 'Same customer, type and amount within ' + Math.round((e.ts - prev.ts) / 1000) + ' seconds of ' + prev.id,
        });
      }
      if (prior.length === 5) {
        const median = [...prior].sort((a, b) => a.amount - b.amount)[2];
        if (paise(e.amount) >= 3 * paise(median.amount)) {
          flags.push({
            reference: e.id, customerId: e.customerId, name: names.get(e.customerId), date: day, amount: e.amount,
            kind: 'spike',
            detail: 'At least 3 × prior five-entry median ' + fmt(median.amount) + '; comparison entries ' + prior.map(p => p.id).join(', '),
          });
        }
      }
    }
    last.set(key, e);
    history.set(e.type, [...prior.slice(-4), e]);
  }
  return flags;
}

function closingAtDay(journal, targetIso) {
  const balances = new Map();
  for (const e of journal) {
    if (dayOf(e.ts) > targetIso) continue;
    const next = (balances.get(e.customerId) || 0) + paise(e.amount) * (e.type === 'udhaar' ? 1 : -1);
    v.check(Number.isSafeInteger(next), 'Account exceeds the supported range.');
    balances.set(e.customerId, next);
  }
  const total = [...balances.values()].reduce((sum, n) => sum + Math.max(0, n), 0);
  v.check(Number.isSafeInteger(total), 'Shop total exceeds the supported range.');
  return total / 100;
}

function lowStockList(products) {
  return products
    .filter(p => p.low)
    .map(p => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      unit: p.unit,
      onHand: p.onHand,
      threshold: p.threshold,
      deficit: Math.max(0, p.threshold - p.onHand),
      severity: p.onHand === 0 ? 'critical' : 'warning',
    }))
    .sort((a, b) => (a.onHand === 0 ? -1 : 1) - (b.onHand === 0 ? -1 : 1) || a.onHand - b.onHand || b.deficit - a.deficit);
}

function buildMorningNarrative(data, lang) {
  const s = data.sections;
  const sc = s.salesAndCollections;
  const ud = s.outstandingUdhaar;
  const ov = s.overdueCustomers;
  const ex = s.expenses;
  const st = s.stockWarnings;
  const topOverdue = ov.customers[0];
  const topLow = st.items[0];
  const isHindiScript = lang === 'hi';
  const isHinglish = lang === 'hinglish';
  const isPunjabi = lang === 'pa';
  const isMarathi = lang === 'mr';
  const isTamil = lang === 'ta';

  if (isHindiScript) {
    const parts = [
      `सुप्रभात बॉस! ${data.day} की बिज़नेस रिपोर्ट तैयार है।`,
      sc.hasSalesData
        ? `आज अब तक नकद बिक्री ${fmt(sc.todaySales)} और ग्राहक वसूली ${fmt(sc.todayCollections)} हुई है (इस महीने कुल बिक्री ${fmt(sc.monthSales)}, वसूली ${fmt(sc.monthCollections)})।`
        : `आज ग्राहक वसूली ${fmt(sc.todayCollections)} और नया उधार ${fmt(sc.todayCredit)} दर्ज है। अभी कोई नकद उत्पाद बिक्री दर्ज नहीं हुई है।`,
      `कुल बाकी उधार ${fmt(ud.totalOutstanding)} (${ud.owingCount} ग्राहक) है।`,
      ov.overdueCount > 0
        ? `ध्यान दें: ${ov.overdueCount} ग्राहकों का ${fmt(ov.overdueTotal)} ओवरड्यू है — सबसे ज़्यादा ${topOverdue.name} (${fmt(topOverdue.overdue)}, ${topOverdue.overdueDays} दिन देरी)।`
        : 'अच्छी बात: अभी कोई ग्राहक ओवरड्यू नहीं है।',
      ex.hasExpenseData
        ? `इस महीने कुल खर्च ${fmt(ex.monthExpenses)} है${ex.monthProfit == null ? ' (कुछ स्टॉक लागत न होने से ट्रेडिंग प्रॉफ़िट अधूरा है)' : ` और अनुमानित ट्रेडिंग लाभ ${fmt(ex.monthProfit)} है`}।`
        : 'इस महीने कोई नकद खर्च दर्ज नहीं हुआ है।',
      !st.hasProducts
        ? 'इन्वेंटरी में अभी कोई उत्पाद नहीं जोड़ा गया है।'
        : st.items.length > 0
          ? `स्टॉक चेतावनी: ${st.items.length} आइटम कम हैं — ${topLow.name} सिर्फ़ ${topLow.onHand} ${topLow.unit} बचा है।`
          : `सभी ${st.productsCount} उत्पादों का स्टॉक पर्याप्त है।`,
    ];
    if (!data.dataSufficiency.sufficientHistory) {
      parts.push(`नोट: अभी केवल ${data.dataSufficiency.activeDays} दिन का रिकॉर्ड है, इसलिए पिछले दिनों से तुलना प्रारंभिक है।`);
    }
    return { narrative: parts.join(' '), spoken: parts.slice(0, 6).join(' ') };
  }

  if (isPunjabi) {
    const parts = [
      `ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਬੌਸ! ${data.day} ਦਾ ਕਾਰੋਬਾਰੀ ਅਪਡੇਟ ਤਿਆਰ ਹੈ।`,
      sc.hasSalesData
        ? `ਅੱਜ ਨਕਦ ਵਿਕਰੀ ${fmt(sc.todaySales)} ਅਤੇ ਵਸੂਲੀ ${fmt(sc.todayCollections)} ਹੋਈ ਹੈ।`
        : `ਅੱਜ ਵਸੂਲੀ ${fmt(sc.todayCollections)} ਅਤੇ ਨਵਾਂ ਉਧਾਰ ${fmt(sc.todayCredit)} ਦਰਜ ਹੈ।`,
      `ਕੁੱਲ ਬਾਕੀ ਉਧਾਰ ${fmt(ud.totalOutstanding)} (${ud.owingCount} ਗਾਹਕ) ਹੈ।`,
      ov.overdueCount > 0
        ? `${ov.overdueCount} ਗਾਹਕਾਂ ਦਾ ${fmt(ov.overdueTotal)} ਓਵਰਡਿਊ ਹੈ (${topOverdue.name}: ${fmt(topOverdue.overdue)})।`
        : 'ਕੋਈ ਗਾਹਕ ਓਵਰਡਿਊ ਨਹੀਂ ਹੈ।',
      st.items.length > 0
        ? `ਸਟਾਕ ਅਲਰਟ: ${st.items.length} ਆਈਟਮ ਘੱਟ ਹਨ (${topLow.name}: ${topLow.onHand} ${topLow.unit})।`
        : st.hasProducts ? `ਸਾਰੇ ${st.productsCount} ਉਤਪਾਦ ਸਟਾਕ ਵਿੱਚ ਹਨ।` : 'ਅਜੇ ਕੋਈ ਉਤਪਾਦ ਸਟਾਕ ਵਿੱਚ ਦਰਜ ਨਹੀਂ।',
    ];
    return { narrative: parts.join(' '), spoken: parts.join(' ') };
  }

  if (isMarathi) {
    const parts = [
      `नमस्कार बॉस! ${data.day} चा बिझनेस अपडेट तयार आहे.`,
      sc.hasSalesData
        ? `आज रोख विक्री ${fmt(sc.todaySales)} आणि वसुली ${fmt(sc.todayCollections)} झाली आहे.`
        : `आज वसुली ${fmt(sc.todayCollections)} आणि नवीन उधार ${fmt(sc.todayCredit)} नोंदवले आहे.`,
      `एकूण बाकी उधार ${fmt(ud.totalOutstanding)} (${ud.owingCount} ग्राहक) आहे.`,
      ov.overdueCount > 0
        ? `लक्ष द्या: ${ov.overdueCount} ग्राहकांचे ${fmt(ov.overdueTotal)} थकीत आहेत (${topOverdue.name}: ${fmt(topOverdue.overdue)}).`
        : 'सध्या कोणतेही थकीत ग्राहक नाहीत.',
      st.items.length > 0
        ? `स्टॉक चेतावणी: ${st.items.length} वस्तू कमी आहेत (${topLow.name}: ${topLow.onHand} ${topLow.unit}).`
        : st.hasProducts ? `सर्व ${st.productsCount} वस्तूंचा स्टॉक पुरेसा आहे.` : 'अजून कोणताही माल स्टॉकमध्ये नोंदवलेला नाही.',
    ];
    return { narrative: parts.join(' '), spoken: parts.join(' ') };
  }

  if (isTamil) {
    const parts = [
      `வணக்கம் பாஸ்! ${data.day} வணிக நிலவரம் தயார்.`,
      sc.hasSalesData
        ? `இன்று ரொக்க விற்பனை ${fmt(sc.todaySales)} மற்றும் வசூல் ${fmt(sc.todayCollections)}.`
        : `இன்று வசூல் ${fmt(sc.todayCollections)} மற்றும் புதிய கடன் ${fmt(sc.todayCredit)}.`,
      `மொத்த நிலுவை ${fmt(ud.totalOutstanding)} (${ud.owingCount} வாடிக்கையாளர்கள்).`,
      ov.overdueCount > 0
        ? `${ov.overdueCount} வாடிக்கையாளர்களிடம் ${fmt(ov.overdueTotal)} தாமத நிலுவை உள்ளது (${topOverdue.name}: ${fmt(topOverdue.overdue)}).`
        : 'தாமத நிலுவை வாடிக்கையாளர்கள் இல்லை.',
      st.items.length > 0
        ? `ஸ்டாக் எச்சரிக்கை: ${st.items.length} பொருட்கள் குறைவாக உள்ளன (${topLow.name}: ${topLow.onHand} ${topLow.unit}).`
        : st.hasProducts ? `அனைத்து ${st.productsCount} பொருட்களும் போதிய ஸ்டாக்கில் உள்ளன.` : 'சரக்குப் பொருட்கள் இன்னும் சேர்க்கப்படவில்லை.',
    ];
    return { narrative: parts.join(' '), spoken: parts.join(' ') };
  }

  if (isHinglish) {
    const parts = [
      `Namaste boss! ${data.day} ka complete business update ready hai.`,
      sc.hasSalesData
        ? `Aaj abhi tak cash sales ${fmt(sc.todaySales)} aur customer collections ${fmt(sc.todayCollections)} hui hain (is mahine total sales ${fmt(sc.monthSales)}, collections ${fmt(sc.monthCollections)}).`
        : `Aaj customer collections ${fmt(sc.todayCollections)} aur naya udhaar ${fmt(sc.todayCredit)} darj hai (abhi koi cash product sale darj nahi hui hai).`,
      `Kul udhaar ${fmt(ud.totalOutstanding)} baaki hai (${ud.owingCount} customers par).`,
      ov.overdueCount > 0
        ? `Dhyan dein: ${ov.overdueCount} customers overdue hain, kul ${fmt(ov.overdueTotal)} — sabse zyada ${topOverdue.name} ka ${fmt(topOverdue.overdue)} (${topOverdue.overdueDays} din late).`
        : 'Badhiya baat: abhi koi customer overdue nahi hai.',
      ex.hasExpenseData
        ? `Is mahine kharcha ${fmt(ex.monthExpenses)} hai${ex.monthProfit == null ? ' (kuch stock cost missing hone se trading profit final nahi ho sakta)' : ` aur trading profit ${fmt(ex.monthProfit)} hai`}.`
        : 'Is mahine abhi koi cash expense darj nahi hua hai.',
      !st.hasProducts
        ? 'Stock & expenses mein abhi koi product add nahi hai.'
        : st.items.length > 0
          ? `Stock alert: ${st.items.length} items kam hain — ${topLow.name} sirf ${topLow.onHand} ${topLow.unit} bacha hai (threshold ${topLow.threshold}).`
          : `Sabhi ${st.productsCount} products ka stock theek hai.`,
    ];
    if (!data.dataSufficiency.sufficientHistory) {
      parts.push(`Note: Abhi sirf ${data.dataSufficiency.activeDays} din ka data hai, isliye pichhle dino se trend comparison shuruati hai.`);
    }
    return { narrative: parts.join(' '), spoken: parts.slice(0, 6).join(' ') };
  }

  // English default
  const parts = [
    `Good morning, boss. Here is your business briefing for ${data.day}.`,
    sc.hasSalesData
      ? `Recorded cash sales today are ${fmt(sc.todaySales)} with ${fmt(sc.todayCollections)} in customer collections (${fmt(sc.monthSales)} sales and ${fmt(sc.monthCollections)} collections this month).`
      : `Customer collections today stand at ${fmt(sc.todayCollections)} with ${fmt(sc.todayCredit)} issued in new credit. No cash product sales are recorded yet.`,
    `Total outstanding udhaar is ${fmt(ud.totalOutstanding)} across ${ud.owingCount} customer${ud.owingCount === 1 ? '' : 's'}.`,
    ov.overdueCount > 0
      ? `Attention: ${ov.overdueCount} customer${ov.overdueCount === 1 ? ' is' : 's are'} overdue for ${fmt(ov.overdueTotal)}, led by ${topOverdue.name} (${fmt(topOverdue.overdue)}, ${topOverdue.overdueDays}d overdue).`
      : 'No customers are currently overdue.',
    ex.hasExpenseData
      ? `Month-to-date expenses are ${fmt(ex.monthExpenses)}${ex.monthProfit == null ? '; trading profit is unavailable because some outgoing stock lacks unit cost' : `, with ${fmt(ex.monthProfit)} trading profit`}.`
      : 'No expenses have been recorded this month.',
    !st.hasProducts
      ? 'No inventory products are tracked in Stock & expenses yet.'
      : st.items.length > 0
        ? `Stock alert: ${st.items.length} product${st.items.length === 1 ? '' : 's'} at or below reorder threshold, led by ${topLow.name} (${topLow.onHand} ${topLow.unit} left).`
        : `All ${st.productsCount} tracked products are sufficiently stocked.`,
  ];
  if (!data.dataSufficiency.sufficientHistory) {
    parts.push(`Historical note: Only ${data.dataSufficiency.activeDays} active day(s) of records exist, so period comparisons are preliminary.`);
  }
  return { narrative: parts.join(' '), spoken: parts.slice(0, 6).join(' ') };
}

function buildMorningIntelligence(store, today = istToday(), lang = 'hinglish') {
  return store.atomic(() => {
    const customers = store.customers();
    const names = new Map(customers.map(c => [c.id, c.name]));
    const entries = store.entries();
    const journal = store.journal(entries);
    const snapshot = summarize(customers, entries, today, journal);
    const products = store.commerce.products();
    const events = store.commerce.events();

    const todayIso = snapshot.today;
    const yesterdayDate = addDays(today, -1);
    const yesterdayIso = iso(yesterdayDate);
    const monthBounds = periodBounds('month', today);
    const prevMonthBounds = periodBounds('previousMonth', today);
    const weekStartIso = iso(addDays(today, -6));

    const dayStats = commerceRange(events, journal, todayIso, todayIso);
    const yestStats = commerceRange(events, journal, yesterdayIso, yesterdayIso);
    const weekStats = commerceRange(events, journal, weekStartIso, todayIso);
    const monthStats = commerceRange(events, journal, monthBounds.from, monthBounds.to);
    const prevMonthStats = commerceRange(events, journal, prevMonthBounds.from, prevMonthBounds.to);

    const activeDaySet = new Set([
      ...entries.filter(e => !e.voided).map(e => dayOf(e.ts)),
      ...events.map(e => dayOf(e.ts)),
    ]);
    const activeDays = activeDaySet.size;
    const sufficientHistory = activeDays >= 3;
    const hasLedgerData = customers.length > 0 || entries.some(e => !e.voided);
    const hasMerchandiseData = products.length > 0 || events.length > 0;
    const hasSalesData = events.some(e => e.data.kind === 'sale');
    const hasExpenseData = events.some(e => e.data.kind === 'expense');

    const notices = [];
    if (!hasLedgerData) notices.push('No customers or credit/payment entries are recorded yet.');
    if (!products.length) notices.push('No products are added in Stock & expenses yet, so product sales and stock warnings cannot be evaluated.');
    else if (!hasSalesData) notices.push('Products exist, but no cash sales have been recorded yet. Customer collections are tracked separately from cash sales.');
    if (!hasExpenseData) notices.push('No cash expenses are recorded yet.');
    if (monthStats.missingCost.length > 0) {
      notices.push(`${monthStats.missingCost.length} outgoing stock movement(s) this month lack a recorded unit cost, so trading profit is marked unavailable instead of estimated.`);
    }
    if (!sufficientHistory && (hasLedgerData || hasMerchandiseData)) {
      notices.push(`Only ${activeDays} active day(s) of data exist; multi-day trends and period comparisons will become reliable as more days are recorded.`);
    }

    const yesterdayClosing = closingAtDay(journal, yesterdayIso);
    const topDebtors = snapshot.customers
      .filter(c => c.balance > 0)
      .slice(0, 5)
      .map(c => ({ id: c.id, name: c.name, balance: c.balance, overdue: c.overdue, overdueDays: c.overdueDays, phone: c.phone, lang: c.lang }));

    const overdueCustomers = snapshot.customers
      .filter(c => c.overdue > 0)
      .sort((a, b) => b.overdue - a.overdue || b.overdueDays - a.overdueDays)
      .map(c => ({
        id: c.id, name: c.name, phone: c.phone, lang: c.lang,
        balance: c.balance, overdue: c.overdue, overdueDays: c.overdueDays, overdueSince: c.overdueSince, dueToday: c.dueToday,
      }));
    const overdueTotalPaise = overdueCustomers.reduce((sum, c) => sum + paise(c.overdue), 0);
    const dueTodayList = snapshot.customers.filter(c => c.dueToday > 0).map(c => ({ id: c.id, name: c.name, amount: c.dueToday }));
    const dueTodayTotalPaise = dueTodayList.reduce((sum, c) => sum + paise(c.amount), 0);

    const lowItems = lowStockList(products);
    const outOfStockCount = lowItems.filter(p => p.onHand === 0).length;
    const lowStockCount = lowItems.length;

    // 7-day combined series (ledger credit/payment + commerce sales/expenses)
    const series7d = snapshot.trend.map(b => {
      let daySales = 0n, dayExpenses = 0n;
      for (const e of events) {
        if (dayOf(e.ts) !== b.day) continue;
        if (e.data.kind === 'sale') daySales += BigInt(paise(e.impact.cashIn));
        else if (e.data.kind === 'expense') dayExpenses += BigInt(paise(e.impact.cashOut));
      }
      return {
        day: b.day,
        credit: b.credit,
        payment: b.payment,
        sales: Number(daySales) / 100,
        expenses: Number(dayExpenses) / 100,
      };
    });

    const topProductsMonth = aggregateProductSales(products, events, monthBounds.from, monthBounds.to);
    const unusualMonth = detectUnusual(entries, names, monthBounds.from, monthBounds.to);

    // Observations (deterministic, honest, priority-ranked)
    const observations = [];
    if (overdueCustomers.length > 0) {
      const top = overdueCustomers[0];
      observations.push({
        id: 'overdue-alert',
        priority: 'high',
        title: `${overdueCustomers.length} overdue account${overdueCustomers.length > 1 ? 's' : ''} totaling ${fmt(overdueTotalPaise / 100)}`,
        detail: `${top.name} has the largest overdue balance (${fmt(top.overdue)}, ${top.overdueDays} days past due date ${top.overdueSince}).`,
        metric: fmt(overdueTotalPaise / 100),
      });
    } else if (hasLedgerData) {
      observations.push({
        id: 'overdue-clear',
        priority: 'info',
        title: 'Zero overdue accounts',
        detail: dueTodayList.length ? `${dueTodayList.length} account(s) have installments due today.` : 'All dated customer credits are current.',
        metric: '₹0 overdue',
      });
    }

    if (lowItems.length > 0) {
      const critical = lowItems.filter(i => i.onHand === 0);
      observations.push({
        id: 'stock-alert',
        priority: critical.length ? 'high' : 'medium',
        title: critical.length ? `${critical.length} out of stock, ${lowItems.length} total low-stock item(s)` : `${lowItems.length} product(s) at or below reorder threshold`,
        detail: `${lowItems[0].name} has ${lowItems[0].onHand} ${lowItems[0].unit} remaining (threshold ${lowItems[0].threshold}).`,
        metric: `${lowItems.length} item${lowItems.length > 1 ? 's' : ''}`,
      });
    }

    if (snapshot.total > 0 && topDebtors.length > 0) {
      const topShare = Math.round((paise(topDebtors[0].balance) / paise(snapshot.total)) * 100);
      if (topShare >= 40 && topDebtors.length > 1) {
        observations.push({
          id: 'concentration-risk',
          priority: 'medium',
          title: `Credit concentration: ${topDebtors[0].name} holds ${topShare}% of total udhaar`,
          detail: `${fmt(topDebtors[0].balance)} out of ${fmt(snapshot.total)} total receivables is concentrated in one account.`,
          metric: `${topShare}%`,
        });
      }
    }

    if (monthStats.credit > monthStats.collections && (monthStats.credit > 0 || monthStats.collections > 0)) {
      const gap = rupees(paise(monthStats.credit) - paise(monthStats.collections));
      observations.push({
        id: 'receivables-growing',
        priority: 'medium',
        title: `Monthly credit issued exceeds collections by ${fmt(gap)}`,
        detail: `This month issued ${fmt(monthStats.credit)} on credit and collected ${fmt(monthStats.collections)}, expanding receivables.`,
        metric: `+${fmt(gap)}`,
      });
    } else if (monthStats.collections > monthStats.credit && monthStats.collections > 0) {
      const netReduced = rupees(paise(monthStats.collections) - paise(monthStats.credit));
      observations.push({
        id: 'receivables-shrinking',
        priority: 'info',
        title: `Strong collections: receivables reduced by ${fmt(netReduced)} this month`,
        detail: `Collections (${fmt(monthStats.collections)}) outpaced new credit (${fmt(monthStats.credit)}).`,
        metric: `-${fmt(netReduced)}`,
      });
    }

    if (unusualMonth.length > 0) {
      observations.push({
        id: 'unusual-entries',
        priority: 'medium',
        title: `${unusualMonth.length} unusual ledger pattern${unusualMonth.length > 1 ? 's' : ''} flagged this month`,
        detail: `${unusualMonth[0].name}: ${fmt(unusualMonth[0].amount)} (${unusualMonth[0].detail}).`,
        metric: `${unusualMonth.length} flag${unusualMonth.length > 1 ? 's' : ''}`,
      });
    }

    if (monthStats.missingCost.length > 0) {
      observations.push({
        id: 'missing-cost',
        priority: 'medium',
        title: `Profit unavailable: ${monthStats.missingCost.length} outgoing movement(s) lack unit cost`,
        detail: 'Opening stock added without unit cost prevents exact FIFO COGS calculation for this month.',
        metric: `${monthStats.missingCost.length} uncosted`,
      });
    }

    if (topProductsMonth.ranked.length > 0) {
      const best = topProductsMonth.ranked[0];
      observations.push({
        id: 'top-product',
        priority: 'info',
        title: `Top seller this month: ${best.name}`,
        detail: `${best.unitsSold} ${best.unit} sold generating ${fmt(best.revenue)} cash sales.`,
        metric: fmt(best.revenue),
      });
    }

    if (!sufficientHistory) {
      observations.push({
        id: 'insufficient-history',
        priority: 'info',
        title: 'Limited historical data for multi-day trends',
        detail: `Only ${activeDays} active day(s) found in SQLite. Trend deltas require at least 3 active days.`,
        metric: `${activeDays}d data`,
      });
    }

    // Recommended actions
    const recommendedActions = [];
    for (const c of overdueCustomers.slice(0, 3)) {
      recommendedActions.push({
        id: 'remind-' + c.id,
        priority: c.overdueDays >= 7 ? 'P1' : 'P2',
        title: `Send payment reminder to ${c.name}`,
        detail: `${fmt(c.overdue)} overdue (${c.overdueDays} days past ${c.overdueSince}).`,
        kind: 'remind',
        customerId: c.id,
        customerName: c.name,
      });
    }
    for (const item of lowItems.slice(0, 3)) {
      recommendedActions.push({
        id: 'restock-' + item.id,
        priority: item.onHand === 0 ? 'P1' : 'P2',
        title: `${item.onHand === 0 ? 'Urgently restock' : 'Reorder'} ${item.name}`,
        detail: `Only ${item.onHand} ${item.unit} left (reorder threshold: ${item.threshold}).`,
        kind: 'restock',
        productId: item.id,
        productName: item.name,
      });
    }
    for (const d of dueTodayList.slice(0, 2)) {
      if (!recommendedActions.some(a => a.customerId === d.id)) {
        recommendedActions.push({
          id: 'duetoday-' + d.id,
          priority: 'P2',
          title: `Follow up with ${d.name} (due today)`,
          detail: `${fmt(d.amount)} installment is due today (${todayIso}).`,
          kind: 'remind',
          customerId: d.id,
          customerName: d.name,
        });
      }
    }
    if (!products.length) {
      recommendedActions.push({
        id: 'setup-products',
        priority: 'P3',
        title: 'Add products in Stock & expenses',
        detail: 'Track cash sales, FIFO inventory cost, low-stock alerts, and trading profit.',
        kind: 'open_business',
      });
    }
    if (unusualMonth.length > 0) {
      recommendedActions.push({
        id: 'review-unusual',
        priority: 'P2',
        title: 'Review unusual transactions this month',
        detail: `${unusualMonth.length} entry flag(s) detected (possible duplicate or 3× median spike).`,
        kind: 'ask',
        question: 'Unusual transactions this month',
      });
    }

    const salesDeltaPct = yestStats.saleCount > 0 ? pctDelta(dayStats.sales, yestStats.sales) : null;
    const collectionsDeltaPct = yestStats.collections > 0 ? pctDelta(dayStats.collections, yestStats.collections) : null;

    const morningBase = {
      day: todayIso,
      yesterday: yesterdayIso,
      monthFrom: monthBounds.from,
      revision: store.revision,
      lang,
      dataSufficiency: {
        activeDays,
        sufficientHistory,
        hasLedgerData,
        hasMerchandiseData,
        hasSalesData,
        hasExpenseData,
        missingCostMonthCount: monthStats.missingCost.length,
        notices,
      },
      sections: {
        salesAndCollections: {
          priority: (dayStats.sales > 0 || dayStats.collections > 0) ? 'info' : 'medium',
          hasSalesData,
          todaySales: dayStats.sales,
          yesterdaySales: yestStats.sales,
          monthSales: monthStats.sales,
          todaySaleCount: dayStats.saleCount,
          todayCollections: dayStats.collections,
          yesterdayCollections: yestStats.collections,
          monthCollections: monthStats.collections,
          todayCredit: dayStats.credit,
          yesterdayCredit: yestStats.credit,
          monthCredit: monthStats.credit,
          cashInflowToday: rupees(paise(dayStats.sales) + paise(dayStats.collections)),
          cashInflowYesterday: rupees(paise(yestStats.sales) + paise(yestStats.collections)),
          salesDeltaPct,
          collectionsDeltaPct,
          evidence: [
            ...dayStats.saleRows.slice(-5).map(e => ({ reference: e.id, date: dayOf(e.ts), amount: e.impact.cashIn, detail: 'Cash sale · ' + e.data.quantity + ' × ' + fmt(e.data.unitPrice) })),
            ...dayStats.collectionRows.slice(-5).map(e => ({ reference: e.id, name: names.get(e.customerId), customerId: e.customerId, date: dayOf(e.ts), amount: e.amount, detail: 'Customer payment' + (e.reversal ? ' reversal' : '') })),
          ],
        },
        outstandingUdhaar: {
          priority: snapshot.total > 0 ? 'medium' : 'info',
          totalOutstanding: snapshot.total,
          owingCount: snapshot.owingCount,
          customerCount: snapshot.customerCount,
          yesterdayClosing,
          changeFromYesterday: rupees(paise(snapshot.total) - paise(yesterdayClosing)),
          topDebtors,
        },
        overdueCustomers: {
          priority: overdueCustomers.length > 0 ? 'high' : 'clear',
          overdueTotal: overdueTotalPaise / 100,
          overdueCount: overdueCustomers.length,
          dueTodayTotal: dueTodayTotalPaise / 100,
          dueTodayCount: dueTodayList.length,
          customers: overdueCustomers,
          dueTodayList,
        },
        expenses: {
          priority: exPriority(monthStats),
          hasExpenseData,
          todayExpenses: dayStats.expenses,
          yesterdayExpenses: yestStats.expenses,
          monthExpenses: monthStats.expenses,
          monthPurchases: monthStats.purchases,
          monthProfit: monthStats.profit,
          monthCashFlow: monthStats.cashFlow,
          missingCostCount: monthStats.missingCost.length,
          recentExpenses: monthStats.expenseRows.slice(-8).reverse().map(e => ({
            id: e.id, date: dayOf(e.ts), note: e.data.note, amount: e.impact.cashOut,
          })),
        },
        stockWarnings: {
          priority: !products.length ? 'untracked' : outOfStockCount > 0 ? 'high' : lowStockCount > 0 ? 'medium' : 'clear',
          hasProducts: products.length > 0,
          productsCount: products.length,
          outOfStockCount,
          lowStockCount,
          items: lowItems,
        },
        trends: {
          priority: 'info',
          series7d,
          collections7d: weekStats.collections,
          credit7d: weekStats.credit,
          sales7d: weekStats.sales,
          expenses7d: weekStats.expenses,
          monthCredit: monthStats.credit,
          monthCollections: monthStats.collections,
          monthSales: monthStats.sales,
          monthExpenses: monthStats.expenses,
          prevMonthCollections: prevMonthStats.collections,
          prevMonthSales: prevMonthStats.sales,
          sufficientHistory,
          topProductsMonth: topProductsMonth.ranked.slice(0, 5),
        },
      },
      observations,
      recommendedActions,
    };

    const voiceText = buildMorningNarrative(morningBase, lang);
    morningBase.narrative = voiceText.narrative;
    morningBase.spoken = voiceText.spoken;

    return {
      ok: true,
      ...sync.identity(store),
      day: todayIso,
      revision: store.revision,
      yesterday: yesterdayIso,
      closing: yesterdayClosing,
      due: dueTodayList,
      credit: snapshot.trend.at(-1).credit,
      collections: snapshot.todayCollections,
      morning: morningBase,
    };
  }, true);
}

function exPriority(monthStats) {
  if (monthStats.profit != null && monthStats.profit < 0) return 'high';
  if (monthStats.missingCost.length > 0) return 'medium';
  return 'info';
}

function buildBrainExplanation(intent, payload, lang) {
  const { from, to, period, customer, metrics, dataAvailability: avail, extra = {} } = payload;
  const periodPhrase = period === 'day' ? (lang === 'en' ? 'today' : lang === 'hi' ? 'आज' : 'aaj')
    : period === 'yesterday' ? (lang === 'en' ? 'yesterday' : lang === 'hi' ? 'कल' : 'kal')
      : period === 'week' ? (lang === 'en' ? 'this week' : lang === 'hi' ? 'इस हफ्ते' : 'is hafte')
        : period === 'previousWeek' ? (lang === 'en' ? 'last week' : lang === 'hi' ? 'पिछले हफ्ते' : 'pichhle hafte')
          : period === 'previousMonth' ? (lang === 'en' ? 'last month' : lang === 'hi' ? 'पिछले महीने' : 'pichhle mahine')
            : period === 'all' ? (lang === 'en' ? 'all time' : lang === 'hi' ? 'अब तक' : 'ab tak')
              : (lang === 'en' ? 'this month' : lang === 'hi' ? 'इस महीने' : 'is mahine');

  if (intent === 'morning_brief') {
    return { answer: extra.morning.narrative, spoken: extra.morning.spoken };
  }

  if (intent === 'health') {
    const m = extra.morning;
    const sc = m.sections.salesAndCollections, ud = m.sections.outstandingUdhaar, ov = m.sections.overdueCustomers, st = m.sections.stockWarnings, ex = m.sections.expenses;
    const topOver = ov.customers[0], topLow = st.items[0];
    if (lang === 'hi') {
      const answer = `बॉस, इस महीने वसूली ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` और नकद बिक्री ${fmt(sc.monthSales)}` : ''} रही है। कुल बाकी उधार ${fmt(ud.totalOutstanding)} है${ov.overdueCount ? `, जिसमें ${ov.overdueCount} ग्राहक ${fmt(ov.overdueTotal)} पर ओवरड्यू हैं (सबसे आगे ${topOver.name})` : ' — कोई ओवरड्यू नहीं है'}। ${ex.monthProfit == null ? (ex.hasExpenseData ? `खर्च ${fmt(ex.monthExpenses)} है (अधूरी लागत के कारण लाभ अधूरा है)।` : 'अभी नकद बिक्री या लागत न होने से लाभ उपलब्ध नहीं है।') : `ट्रेडिंग लाभ ${fmt(ex.monthProfit)} चल रहा है।`} ${st.items.length ? `${st.items.length} सामान कम स्टॉक में हैं (${topLow.name} सिर्फ़ ${topLow.onHand} ${topLow.unit} बचा है)।` : st.hasProducts ? 'स्टॉक स्थिति ठीक है।' : ''}`.trim();
      const spoken = `बॉस, इस महीने वसूली ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` और बिक्री ${fmt(sc.monthSales)}` : ''} हुई है। कुल उधार ${fmt(ud.totalOutstanding)} है${ov.overdueCount ? `, और ${ov.overdueCount} ग्राहक ओवरड्यू हैं—सबसे ज़्यादा ${topOver.name}` : ''}। ${ex.monthProfit != null ? `नेट प्रॉफ़िट ${fmt(ex.monthProfit)} है।` : ''} ${st.items.length ? `ध्यान दें, ${topLow.name} का स्टॉक कम है।` : ''}`.trim();
      return { answer, spoken };
    }
    if (lang === 'hinglish') {
      const profitPart = ex.monthProfit != null
        ? `Trading profit ${fmt(ex.monthProfit)} aur expenses ${fmt(ex.monthExpenses)} hain.`
        : ex.missingCostCount
          ? `Expenses ${fmt(ex.monthExpenses)} hain, par ${ex.missingCostCount} stock movement ki purchase cost missing hone se exact profit unavailable hai.`
          : `Expenses ${fmt(ex.monthExpenses)} darj hain.`;
      const actionCue = ov.overdueCount
        ? `Sabse pehle ${topOver.name} par focus karna sahi rahega — reminder tayyar karun?`
        : st.items.length
          ? `${topLow.name} (${topLow.onHand} ${topLow.unit}) jaldi reorder kar lena chahiye.`
          : 'Sab records control mein hain, boss.';
      const answer = `Boss, business ka haal dekhein: is mahine collections ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` aur cash sales ${fmt(sc.monthSales)}` : ' (abhi cash product sales darj nahi hain)'}. Kul udhaar ${fmt(ud.totalOutstanding)} baaki hai — ${ov.overdueCount ? `${ov.overdueCount} customers par ${fmt(ov.overdueTotal)} overdue hai (top: ${topOver.name})` : 'koi overdue nahi hai'}. ${profitPart} ${st.items.length ? `Alert: ${st.items.length} stock items kam hain.` : st.hasProducts ? 'Stock theek hai.' : 'Stock tracking abhi empty hai.'} ${actionCue}`.trim();
      const spoken = `Boss, is mahine collections ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` aur cash sales ${fmt(sc.monthSales)}` : ''} rahi hain. Kul udhaar ${fmt(ud.totalOutstanding)} baaki hai${ov.overdueCount ? `, aur ${ov.overdueCount} customers overdue hain, sabse pehle ${topOver.name}` : ''}. ${ex.monthProfit != null ? `Net profit ${fmt(ex.monthProfit)} hai.` : ''} ${st.items.length ? `${topLow.name} ka stock bhi low hai.` : ''} ${actionCue}`.trim();
      return { answer, spoken };
    }
    const answer = `Here is where the shop stands, boss: month-to-date collections are ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` with ${fmt(sc.monthSales)} in cash sales` : ' (no cash product sales recorded yet)'}. Outstanding udhaar sits at ${fmt(ud.totalOutstanding)}${ov.overdueCount ? `, with ${ov.overdueCount} overdue account(s) totaling ${fmt(ov.overdueTotal)} led by ${topOver.name}` : ' and zero overdue accounts'}. ${ex.monthProfit != null ? `Trading profit is ${fmt(ex.monthProfit)} after ${fmt(ex.monthExpenses)} in expenses.` : ex.missingCostCount ? `Expenses are ${fmt(ex.monthExpenses)}, though profit is unavailable because ${ex.missingCostCount} stock movement(s) lack unit cost.` : `Recorded expenses are ${fmt(ex.monthExpenses)}.`} ${st.items.length ? `${st.items.length} item(s) need restocking (${topLow.name}: ${topLow.onHand} ${topLow.unit} left).` : st.hasProducts ? 'All tracked stock looks healthy.' : 'No products are added yet.'}`.trim();
    const spoken = `Here's your shop pulse, boss. This month collections are ${fmt(sc.monthCollections)}${sc.hasSalesData ? ` and cash sales are ${fmt(sc.monthSales)}` : ''}. Outstanding credit is ${fmt(ud.totalOutstanding)}${ov.overdueCount ? `, with ${ov.overdueCount} overdue accounts led by ${topOver.name}` : ''}. ${ex.monthProfit != null ? `Trading profit stands at ${fmt(ex.monthProfit)}.` : ''} ${st.items.length ? `Stock warning on ${topLow.name}, only ${topLow.onHand} ${topLow.unit} left.` : ''}`.trim();
    return { answer, spoken };
  }

  if (intent === 'profit') {
    const r = extra.commerce;
    if (!avail.hasProducts && r.expenseCount === 0 && r.saleCount === 0) {
      const msg = lang === 'hi'
        ? `बॉस, ${periodPhrase} कोई नकद उत्पाद बिक्री या खर्च दर्ज नहीं हुआ है, इसलिए ट्रेडिंग लाभ उपलब्ध नहीं है। हाँ, इस बीच ग्राहक उधार ${fmt(r.credit)} और वसूली ${fmt(r.collections)} दर्ज हुई है।`
        : lang === 'hinglish'
          ? `Boss, ${periodPhrase} koi cash product sale ya expense darj nahi hua hai, isliye trading profit calculate nahi ho sakta (zero assume nahi kar sakte). Alag se dekhein to customer credit ${fmt(r.credit)} aur collections ${fmt(r.collections)} hui hain.`
          : `No merchandise cash sales or expenses are recorded for ${periodPhrase}, boss, so trading profit has no merchandise data yet. Separately, customer credit issued was ${fmt(r.credit)} with ${fmt(r.collections)} collected.`;
      return { answer: msg, spoken: msg };
    }
    if (r.profit === null) {
      const msg = lang === 'hi'
        ? `बॉस, ${periodPhrase} नकद बिक्री ${fmt(r.sales)} और खर्च ${fmt(r.expenses)} हैं, लेकिन ${r.missingCost.length} स्टॉक निकासी की लागत न होने से सटीक लाभ उपलब्ध नहीं है।`
        : lang === 'hinglish'
          ? `Boss, ${periodPhrase} cash sales ${fmt(r.sales)} aur expenses ${fmt(r.expenses)} darj hain, par ${r.missingCost.length} stock lot ki purchase cost missing hone se exact profit unavailable hai.`
          : `For ${periodPhrase}, boss, cash sales are ${fmt(r.sales)} and expenses are ${fmt(r.expenses)}, but trading profit is unavailable because ${r.missingCost.length} outgoing stock movement(s) lack a recorded unit cost.`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hi') {
      const msg = `बॉस, ${periodPhrase} आपका नेट ट्रेडिंग लाभ ${fmt(r.profit)} रहा है — ${fmt(r.sales)} की नकद बिक्री में से ${fmt(r.saleCost)} की लागत${r.writeOff ? `, ${fmt(r.writeOff)} राइट-ऑफ` : ''} और ${fmt(r.expenses)} खर्च घटाकर।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const msg = `Boss, ${periodPhrase} aapka net trading profit ${fmt(r.profit)} raha hai — ${fmt(r.sales)} ki cash sales mein se ${fmt(r.saleCost)} stock cost${r.writeOff ? `, ${fmt(r.writeOff)} write-off` : ''} aur ${fmt(r.expenses)} expenses nikalne ke baad.`;
      return { answer: msg, spoken: msg };
    }
    const msg = `Your trading profit for ${periodPhrase} is ${fmt(r.profit)}, boss — that's ${fmt(r.sales)} in cash sales after subtracting ${fmt(r.saleCost)} in stock cost${r.writeOff ? `, ${fmt(r.writeOff)} in write-offs,` : ''} and ${fmt(r.expenses)} in expenses.`;
    return { answer: msg, spoken: msg };
  }

  if (intent === 'expenses') {
    const r = extra.commerce;
    if (r.expenseCount === 0) {
      const msg = lang === 'hi'
        ? `बॉस, ${periodPhrase} कोई नकद खर्च दर्ज नहीं हुआ है।`
        : lang === 'hinglish'
          ? `Boss, ${periodPhrase} koi cash expense darj nahi hua hai (paid purchases: ${fmt(r.purchases)}).`
          : `No expenses were recorded for ${periodPhrase}, boss. Paid stock purchases totaled ${fmt(r.purchases)}.`;
      return { answer: msg, spoken: msg };
    }
    const top = extra.topExpense;
    if (lang === 'hi') {
      const msg = `बॉस, ${periodPhrase} कुल ${r.expenseCount} खर्चों में ${fmt(r.expenses)} लगे हैं${top ? `, जिसमें सबसे बड़ा ${top.data.note} पर ${fmt(top.impact.cashOut)} था` : ''}।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const msg = `Boss, ${periodPhrase} kul ${r.expenseCount} entries mein ${fmt(r.expenses)} kharch hue${top ? ` — sabse bada kharcha ${top.data.note} par ${fmt(top.impact.cashOut)} tha` : ''}.${r.purchases ? ` Saath hi stock purchase par ${fmt(r.purchases)} gaye hain.` : ''}`;
      return { answer: msg, spoken: msg };
    }
    const msg = `Expenses for ${periodPhrase} come to ${fmt(r.expenses)} across ${r.expenseCount} items, boss${top ? `, led by ${top.data.note} at ${fmt(top.impact.cashOut)}` : ''}.`;
    return { answer: msg, spoken: msg };
  }

  if (intent === 'cashflow') {
    const r = extra.commerce;
    if (lang === 'hi') {
      const msg = `बॉस, ${periodPhrase} शुद्ध कैश फ्लो ${fmt(r.cashFlow)} है — ${fmt(r.collections)} वसूली और ${fmt(r.sales)} बिक्री से आया, और ${fmt(r.purchases)} खरीद व ${fmt(r.expenses)} खर्च में गया।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const msg = `Boss, ${periodPhrase} net cash flow ${fmt(r.cashFlow)} raha — ${fmt(r.collections)} vasooli aur ${fmt(r.sales)} cash sales andar aaye, aur ${fmt(r.purchases)} purchases plus ${fmt(r.expenses)} expenses bahar gaye.`;
      return { answer: msg, spoken: msg };
    }
    const msg = `Net cash flow for ${periodPhrase} is ${fmt(r.cashFlow)}, boss: ${fmt(r.collections)} collected plus ${fmt(r.sales)} in cash sales, minus ${fmt(r.purchases)} for purchases and ${fmt(r.expenses)} in expenses.`;
    return { answer: msg, spoken: msg };
  }

  if (intent === 'top_products') {
    const { productsCount, totalSaleEvents, ranked } = extra.productSales;
    if (productsCount === 0) {
      const msg = lang === 'hi'
        ? 'बॉस, अभी स्टॉक अनुभाग में कोई उत्पाद दर्ज नहीं है, इसलिए सबसे ज़्यादा बिकने वाले उत्पाद की जानकारी उपलब्ध नहीं है।'
        : lang === 'hinglish'
          ? 'Boss, Stock & expenses mein abhi koi product add nahi hai, isliye best-selling item ka data available nahi hai.'
          : 'No products are set up in Stock & expenses yet, boss, so top-selling rankings aren’t available yet.';
      return { answer: msg, spoken: msg };
    }
    if (totalSaleEvents === 0) {
      const msg = lang === 'hi'
        ? `दुकान में ${productsCount} उत्पाद हैं, लेकिन ${periodPhrase} कोई नकद बिक्री दर्ज नहीं हुई है।`
        : lang === 'hinglish'
          ? `Shop mein ${productsCount} products hain, boss, par ${periodPhrase} koi cash sale darj nahi hui hai.`
          : `You have ${productsCount} tracked product(s), boss, though no cash sales were logged for ${periodPhrase}.`;
      return { answer: msg, spoken: msg };
    }
    const top = ranked[0];
    if (lang === 'hi') {
      const msg = `बॉस, ${periodPhrase} सबसे ज़्यादा ${top.name} बिका है — ${top.unitsSold} ${top.unit}, कुल ${fmt(top.revenue)} की बिक्री। अभी ${top.onHand} ${top.unit} हाथ में हैं।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const second = ranked[1] ? ` Uske baad ${ranked[1].name} (${ranked[1].unitsSold} ${ranked[1].unit}, ${fmt(ranked[1].revenue)}) chal raha hai.` : '';
      const msg = `Boss, ${periodPhrase} sabse zyada ${top.name} bika hai — ${top.unitsSold} ${top.unit}, ${fmt(top.revenue)} ki cash sales ke saath (abhi ${top.onHand} ${top.unit} bacha hai).${second}`;
      return { answer: msg, spoken: msg };
    }
    const msg = `Your top mover for ${periodPhrase} is ${top.name}, boss — ${top.unitsSold} ${top.unit} sold bringing in ${fmt(top.revenue)}, with ${top.onHand} ${top.unit} left on hand.`;
    return { answer: msg, spoken: msg };
  }

  if (intent === 'low_stock') {
    const { productsCount, items } = extra.stock;
    if (productsCount === 0) {
      const msg = lang === 'hi'
        ? 'बॉस, अभी कोई उत्पाद स्टॉक में नहीं जोड़ा गया है, इसलिए स्टॉक चेतावनी उपलब्ध नहीं है।'
        : lang === 'hinglish'
          ? 'Boss, abhi Stock & expenses mein koi product darj nahi hai, isliye stock data missing hai.'
          : 'No products are added in Stock & expenses yet, boss, so stock alerts aren’t available yet.';
      return { answer: msg, spoken: msg };
    }
    if (items.length === 0) {
      const msg = lang === 'hi'
        ? `सब बढ़िया है बॉस! सभी ${productsCount} उत्पादों का स्टॉक पर्याप्त है।`
        : lang === 'hinglish'
          ? `All clear hai boss! Sabhi ${productsCount} products ka stock apni reorder limit se safely upar hai.`
          : `All ${productsCount} tracked products are comfortably stocked, boss.`;
      return { answer: msg, spoken: msg };
    }
    const listAnswer = items.slice(0, 3).map(i => `${i.name} (${i.onHand} ${i.unit} left, limit ${i.threshold})`).join(', ');
    const listSpoken = items.slice(0, 3).map(i => `${i.name}, sirf ${i.onHand} ${i.unit} bacha hai`).join('; ');
    if (lang === 'hi') {
      const msg = `बॉस, ${items.length} सामान जल्द खत्म होने वाले हैं: ${items.slice(0, 3).map(i => `${i.name} (${i.onHand} ${i.unit} बचा)`).join(', ')}। समय पर मंगवा लें।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      return {
        answer: `Boss, ${items.length} item(s) jaldi khatam hone wale hain: ${listAnswer}. Order plan kar lein kya?`,
        spoken: `Boss, ${items.length} stock items jaldi khatam hone wale hain — ${listSpoken}. Reorder plan kar lena sahi rahega.`
      };
    }
    return {
      answer: `Heads-up, boss: ${items.length} item(s) are running low or out of stock — ${listAnswer}.`,
      spoken: `Heads-up, boss: ${items.length} stock items are low — ${items.slice(0, 3).map(i => `${i.name} with ${i.onHand} ${i.unit} remaining`).join(', ')}.`
    };
  }

  if (intent === 'overdue') {
    const ov = extra.overdueList || [];
    const total = metrics[0]?.value ?? 0;
    if (ov.length === 0) {
      const msg = lang === 'hi'
        ? `${customer ? customer + ' पर' : 'अभी'} कोई ओवरड्यू बाकी नहीं है, बॉस।`
        : lang === 'hinglish'
          ? `${customer ? customer + ' par' : 'Abhi'} koi overdue nahi hai, boss — sab accounts time par hain.`
          : `${customer ? customer + ' has' : 'Zero customers have'} overdue balances right now, boss.`;
      return { answer: msg, spoken: msg };
    }
    const top = ov[0];
    if (lang === 'hi') {
      const msg = `बॉस, ${ov.length} ग्राहक ओवरड्यू हैं, कुल ${fmt(total)} अटका है। सबसे ऊपर ${top.name} हैं (${fmt(top.overdue)}, ${top.overdueDays} दिन देरी) — इन्हें याद दिलाएँ?`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const namesList = ov.slice(0, 3).map(c => `${c.name} (${fmt(c.overdue)}, ${c.overdueDays}d late)`).join(', ');
      return {
        answer: `Boss, abhi ${ov.length} customer overdue hain, kul ${fmt(total)} atka hai: ${namesList}. Sabse pehle ${top.name} ko reminder bhejun?`,
        spoken: `Boss, abhi ${ov.length} customers overdue hain, total ${fmt(total)}. Sabse aage ${top.name} hain, ${fmt(top.overdue)} par ${top.overdueDays} din late. Reminder tayyar karun?`
      };
    }
    return {
      answer: `${ov.length} customer(s) are overdue for ${fmt(total)}, boss, led by ${top.name} (${fmt(top.overdue)}, ${top.overdueDays} days overdue). Want me to prepare a reminder?`,
      spoken: `${ov.length} customers are overdue totaling ${fmt(total)}, boss, led by ${top.name} at ${fmt(top.overdue)}, ${top.overdueDays} days overdue. Want me to prepare a reminder?`
    };
  }

  if (intent === 'outstanding') {
    const total = metrics[0]?.value ?? 0, count = metrics[1]?.value ?? 0;
    if (lang === 'hi') {
      const msg = `बॉस, ${customer ? customer + ' का' : 'कुल'} बकाया ${fmt(total)} है (${count} खाते)।`;
      return { answer: msg, spoken: msg };
    }
    if (lang === 'hinglish') {
      const msg = `Boss, ${customer ? customer + ' ka' : 'abhi kul'} ${fmt(total)} udhaar baaki hai (${count} customer accounts par).`;
      return { answer: msg, spoken: msg };
    }
    const msg = `${customer ? customer + ' owes' : 'Total outstanding credit is'} ${fmt(total)} across ${count} account(s), boss.`;
    return { answer: msg, spoken: msg };
  }

  if (intent === 'summary') {
    const credit = metrics[0]?.value ?? 0, pay = metrics[1]?.value ?? 0, net = metrics[2]?.value ?? 0;
    if (lang === 'hinglish') {
      return {
        answer: `Boss, ${periodPhrase} ka hisaab: naya udhaar ${fmt(credit)}, vasooli ${fmt(pay)}, aur net baaki badlav ${fmt(net)}.`,
        spoken: `Boss, ${periodPhrase} naya udhaar ${fmt(credit)} likha gaya aur ${fmt(pay)} jama hue.`
      };
    }
    if (lang === 'hi') {
      return {
        answer: `बॉस, ${periodPhrase} का हिसाब: नया उधार ${fmt(credit)}, वसूली ${fmt(pay)}, और शुद्ध बदलाव ${fmt(net)}।`,
        spoken: `बॉस, ${periodPhrase} नया उधार ${fmt(credit)} और वसूली ${fmt(pay)} रही।`
      };
    }
    const answer = `${periodPhrase} summary, boss: ${fmt(credit)} credit issued, ${fmt(pay)} collected, net change ${fmt(net)}.`;
    const spoken = `Here's ${periodPhrase}'s summary, boss: ${fmt(credit)} issued in credit and ${fmt(pay)} collected.`;
    return { answer, spoken };
  }

  if (intent === 'collections') {
    const pay = metrics[0]?.value ?? 0;
    const answer = lang === 'hinglish'
      ? `Boss, ${periodPhrase} ${customer ? customer + ' se ' : ''}net collections ${fmt(pay)} rahi hain.`
      : `${customer ? customer + ' collections' : 'Net collections'} for ${periodPhrase}, boss: ${fmt(pay)}.`;
    return { answer, spoken: answer };
  }

  if (intent === 'sales') {
    const sales = metrics[0]?.value ?? 0;
    const answer = lang === 'hinglish'
      ? `Boss, ${periodPhrase} darj cash bikri ${fmt(sales)} hui hai.`
      : `Recorded cash sales for ${periodPhrase} are ${fmt(sales)}, boss.`;
    return { answer, spoken: answer };
  }

  if (intent === 'trends') {
    const t = extra.trends;
    if (!t.sufficientHistory) {
      const msg = lang === 'hinglish'
        ? `Boss, abhi sirf ${avail.activeDays} din ka record hai, isliye trend comparison abhi shuruati hai. Pichhle 7 din mein collections ${fmt(t.collections7d)} aur cash sales ${fmt(t.sales7d)} rahi hain.`
        : `Historical data is limited right now (${avail.activeDays} active day(s)), boss. Over the last 7 days, collections were ${fmt(t.collections7d)} and cash sales were ${fmt(t.sales7d)}.`;
      return { answer: msg, spoken: msg };
    }
    const msg = lang === 'hinglish'
      ? `Boss, pichhle 7 din mein collections ${fmt(t.collections7d)}, udhaar ${fmt(t.credit7d)}, cash sales ${fmt(t.sales7d)} aur expenses ${fmt(t.expenses7d)} rahe hain.`
      : `Last 7 days in review, boss: ${fmt(t.collections7d)} collected, ${fmt(t.credit7d)} in credit, ${fmt(t.sales7d)} in cash sales, and ${fmt(t.expenses7d)} in expenses.`;
    return { answer: msg, spoken: msg };
  }

  const fallback = metrics.map(m => `${m.label}: ${m.unit === 'INR' ? fmt(m.value) : m.value}`).join(', ');
  return { answer: fallback, spoken: fallback };
}

function suggestedFollowUps(intent, lang, extra = {}) {
  if (lang === 'hi') {
    const map = {
      health: ['इस महीने कितना प्रॉफ़िट हुआ?', 'कौन से ग्राहक ओवरड्यू हैं?', 'कौन सा स्टॉक जल्द खत्म होने वाला है?'],
      morning_brief: ['सबसे ज़्यादा बिकने वाला प्रोडक्ट कौन सा है?', 'इस महीने कितना खर्च हुआ?', 'कौन से ग्राहक ओवरड्यू हैं?'],
      profit: ['इस महीने कितना खर्च हुआ?', 'सबसे ज़्यादा बिकने वाला प्रोडक्ट कौन सा है?', 'पिछले महीने का प्रॉफ़िट बताओ'],
      expenses: ['इस महीने कितना प्रॉफ़िट हुआ?', 'कैश फ़्लो कैसा है?', 'आज का पूरा अपडेट दो'],
      top_products: ['कौन सा स्टॉक जल्द खत्म होने वाला है?', 'इस महीने कितना प्रॉफ़िट हुआ?', 'आज कितनी बिक्री हुई?'],
      low_stock: ['सबसे ज़्यादा बिकने वाला प्रोडक्ट कौन सा है?', 'आज का पूरा अपडेट दो'],
      overdue: ['कुल उधार कितना बाकी है?', 'इस महीने की वसूली बताओ'],
      outstanding: ['कौन से ग्राहक ओवरड्यू हैं?', 'इस महीने की वसूली बताओ', 'असामान्य लेनदेन दिखाओ'],
      summary: ['इस महीने कितना प्रॉफ़िट हुआ?', 'कौन से ग्राहक ओवरड्यू हैं?'],
    };
    return map[intent] || ['मेरा बिज़नेस कैसा चल रहा है?', 'आज का पूरा अपडेट दो'];
  }
  if (lang === 'en') {
    const map = {
      health: ['How much profit this month?', 'Which customers are overdue?', 'Which stock is running low?'],
      morning_brief: ['Top selling products this month', 'Expenses this month', 'Unusual transactions this month'],
      profit: ['Expenses this month', 'Top selling products this month', 'What about last month?'],
      expenses: ['How much profit this month?', 'Cash flow this month', 'Give me today’s complete business update'],
      top_products: ['Which stock is running low?', 'How much profit this month?', 'Cash sales today'],
      low_stock: ['Top selling products this month', 'Give me today’s complete business update'],
      overdue: ['Total outstanding credit', 'Collections this month'],
      outstanding: ['Which customers are overdue?', 'Collections this month', 'Unusual transactions this month'],
      summary: ['How much profit this month?', 'Which customers are overdue?'],
    };
    return map[intent] || ['How is my business doing?', 'Give me today’s complete business update'];
  }
  const map = {
    health: ['Is mahine kitna profit hua?', 'Kaunse customers overdue hain?', 'Kaunsa stock jaldi khatam hone wala hai?'],
    morning_brief: ['Sabse zyada bikne wala product kaunsa hai?', 'Is mahine kitna kharcha hua?', 'Kaunse customers overdue hain?'],
    profit: ['Is mahine kitna kharcha hua?', 'Sabse zyada bikne wala product kaunsa hai?', 'Pichhle mahine kitna profit hua?'],
    expenses: ['Is mahine kitna profit hua?', 'Cash flow kaisa hai?', 'Aaj ka complete business update do'],
    top_products: ['Kaunsa stock jaldi khatam hone wala hai?', 'Is mahine kitna profit hua?', 'Aaj kitni bikri hui?'],
    low_stock: ['Sabse zyada bikne wala product kaunsa hai?', 'Aaj ka complete business update do'],
    overdue: ['Kitna udhaar abhi baaki hai?', 'Is mahine kitni collections hui?'],
    outstanding: ['Kaunse customers overdue hain?', 'Is mahine kitni collections hui?', 'Unusual transactions this month'],
    summary: ['Is mahine kitna profit hua?', 'Kaunse customers overdue hain?'],
  };
  const list = [...(map[intent] || ['Bahi, mera business kaisa chal raha hai?', 'Bahi, aaj ka complete business update do'])];
  if (extra.topCustomerName && intent === 'outstanding') {
    list.unshift(`${extra.topCustomerName} ka hisaab bata`);
  }
  return list.slice(0, 3);
}

module.exports = {
  paise,
  rupees,
  fmt,
  detectQueryLang,
  periodBounds,
  commerceRange,
  aggregateProductSales,
  detectUnusual,
  lowStockList,
  buildMorningIntelligence,
  buildBrainExplanation,
  suggestedFollowUps,
};
