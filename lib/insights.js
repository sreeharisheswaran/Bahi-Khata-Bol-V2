'use strict';

const v = require('./validate');
const { iso, istToday, addDays } = require('./parser');
const { dayOf } = require('./analytics');
const brain = require('./brain');

const templates = [
  ['morning_brief', /^(?:(?:complete|full|poora|pura|subah ka|morning|daily|aaj ka) (?:business |shop )?(?:update|briefing|brief|report|haal)|morning intelligence|aaj ka complete (?:business )?update(?: do)?|complete business update(?: do)?|subah ka update|आज का (?:पूरा|कम्प्लीट) (?:बिजनेस )?(?:अपडेट|हाल)(?: दो)?|सुबह का अपडेट)$/u],
  ['health', /^(?:(?:mera |hamara |apna |my )?(?:business|shop|dhanda|karobar|vyapar|dukaan) (?:kaisa chal raha(?: hai)?|kaisa hai|ka haal(?: batao| bata)?)|how (?:is|are) (?:my |the )?(?:business|shop|sales and business)(?: doing| going)?|business (?:health|status|haal)|shop health|what should i (?:do|focus on)|what(?:s| is) urgent|anything urgent|what needs attention|sabse (?:pehle|zaroori) kya(?: karun| hai)?|abhi kya karun|kya focus karun|kya urgent hai|koi urgent(?: kaam)?|aaj ka plan|मेरा (?:बिजनेस|धंधा|कारोबार|व्यापार) कैसा चल रहा है|धंधा कैसा चल रहा है|बिजनेस का हाल)$/u],
  ['profit', /^(?:(?:kitna |how much )?(?:net |trading )?(?:profit|munafa|fayda|kamai|p l|pnl|लाभ|मुनाफा|नफा|फायदा|प्रॉफिट)(?: hua(?: hai)?| hai| kitna hua| kitna hai)?|is .* profit|kitna munafa hua|what is (?:my |the )?profit)$/u],
  ['expenses', /^(?:(?:kitna |how much |total )?(?:expenses?|spending|kharcha|kharch|खर्च|खर्चा|खरच|செலவு)(?: hua(?: hai)?| hai| kitna hua| kitna hai)?|what did i spend)$/u],
  ['cashflow', /^(?:(?:net )?(?:cash ?flow|cash position|रोकड़|कैश फ्लो)(?: kaisa hai| kitna hai| status)?)$/u],
  ['top_products', /^(?:(?:sabse (?:zyada|jada)|most|top|best) (?:bikne wala |bikne wale |selling |sold )?(?:products?|items?|samaan|maal)(?: kaunsa hai| kaunse hain| list)?|kaunsa (?:product|item|samaan) sabse (?:zyada|jada) (?:bika|bikta hai|bikne wala hai)|सबसे ज्यादा बिकने (?:वाला|वाले) (?:प्रोडक्ट|सामान|आइटम)(?: कौन सा है)?|அதிகம் விற்கும் பொருள்)$/u],
  ['low_stock', /^(?:(?:kaunsa |kaunse |which )?(?:stock|maal|items?|products?) (?:jaldi )?(?:khatam hone wala(?: hai)?|khatam ho raha(?: hai)?|running low|is low|are low)|(?:low|out of) stock(?: items| products| alerts?| warnings?)?|stock (?:warnings?|alerts?|status)|reorder(?: list| items)?|(?:कौन सा|कौन से) स्टॉक (?:जल्द )?(?:खत्म होने वाला|कम) है|कम स्टॉक|ஸ்டாக் குறைவு)$/u],
  ['trends', /^(?:(?:business |shop |sales )?trends?|growth|comparison|pichhle (?:hafte|mahine) se (?:comparison|kaisa hai)|weekly trend)$/u],
  ['outstanding', /^(?:(?:total |my |customer |abhi |kul )?(?:outstanding(?: credit| balance)?|balance|dues?|udhaar(?: abhi)?|udhar(?: abhi)?)|how much (?:credit is outstanding|is outstanding|is owed|does customer owe|do customers owe)|who owes (?:me )?money|customer (?:ka |ki |ke )?(?:balance|outstanding|hisaab|hisab)|(?:hisaab|hisab)|(?:kitna |kul |abhi kitna )?(?:udhaar|udhar|baaki|baki)(?: abhi)?(?: baaki| baki)?(?: hai)?|कुल (?:उधार |बकाया |बाकी )?(?:कितना )?(?:बाकी|बकाया) है|कितना उधार अभी बाकी है|कुल बाकी|कितना बाकी है|कुल बकाया|kitna baaki hai|மொத்த பாக்கி|ਇਕੁੱਲ ਬਾਕੀ|ਕੁੱਲ ਬਾਕੀ|एकूण बाकी)$/u],
  ['sales', /^(?:cash sales|sales|how much did (?:we|i) sell|kitni bikri hui|कितनी बिक्री हुई|किती विक्री झाली|ਕਿੰਨੀ ਵਿਕਰੀ ਹੋਈ|எவ்வளவு விற்பனை)$/u],
  ['collections', /^(?:collections?|net collections?|payments received|how much (?:did (?:i|we) collect|was collected|did customer pay)|what did customer pay|customer (?:payments|collections)|kitni (?:collections?|vasooli) hui|वसूली|कितनी वसूली हुई|कितना जमा हुआ|किती जमा झाले|ਕਿੰਨੀ ਵਸੂਲੀ ਹੋਈ|வசூல்)$/u],
  ['overdue', /^(?:(?:which |who is |kaunse |kaun |kis |kiska )?(?:customers? (?:are |is )?)?overdue(?: customers| accounts| credit| hain| hai)?|overdue (?:customers?|accounts?|list|kaun hai)|(?:kaunse|kaun) customers? overdue (?:hain|hai)|who should i (?:remind|call)|kisko (?:call karun|remind karun|yaad dilana hai|reminder bhejun)|किसका पैसा (?:अटका|बाकी|ओवरड्यू) है|(?:कौन से |कौन )?(?:ग्राहक |कस्टमर )?ओवरड्यू(?: हैं| है| ग्राहक| कस्टमर)?|ओवरड्यू (?:ग्राहक|कस्टमर)|अतिदेय ग्राहक|थकीत ग्राहक|தாமதமான கணக்குகள்|ਬਕਾਇਆ ਗਾਹਕ)$/u],
  ['activity', /^(?:customer activity|most active customers?|which customers (?:are|were) (?:most )?active|who (?:was|is) most active|activity|active customers|ग्राहक गतिविधि)$/u],
  ['summary', /^(?:(?:business |shop |ledger |customer )?(?:summary|report)|what happened|kya hua(?: tha)?|सारांश|सार|சுருக்கம்|सारखी माहिती)$/u],
  ['unusual', /^(?:unusual (?:activity|transactions|patterns)|anything unusual|possible duplicates|duplicate transactions|असामान्य लेनदेन)$/u],
];

const normal = s => s.normalize('NFKC').toLowerCase().replace(/ज़|ज\u093c/gu,'ज').replace(/फ़|फ\u093c/gu,'फ').replace(/क़|क\u093c/gu,'क').replace(/ख़|ख\u093c/gu,'ख').replace(/ग़|ग\u093c/gu,'ग').replace(/[’']/g, '').replace(/[^\p{L}\p{M}\p{N} -]/gu, ' ').replace(/\s+/g, ' ').trim();
const display = n => { v.check(Number.isSafeInteger(n), 'This total exceeds the supported range.'); return n / 100; };
const cents = e => Math.round(e.amount * 100);
const metric = (label, value, unit = 'INR') => ({ label, value, unit });

const WRITE_LIKE = /\b(?:likh|likho|likh do|write|add|record|jama kar|give|gave|paid \d|pay \d|udhaar likh)\b/iu;

function extractPeriod(q) {
  const markers = [
    [/\b(?:last month|previous month|pichhle mahine|pichle mahine)\b|पिछले महीने|मागील महिन्यात|ਪਿਛਲੇ ਮਹੀਨੇ/g, 'previousMonth'],
    [/\b(?:last week|previous week|pichhle hafte|pichle hafte)\b|पिछले हफ्ते|मागील आठवड्यात|ਪਿਛਲੇ ਹਫ਼ਤੇ/g, 'previousWeek'],
    [/\b(?:this month|monthly|month to date|this months|is mahine|iss mahine|mahine)\b|इस महीने|या महिन्यात|இந்த மாதம்|ਇਸ ਮਹੀਨੇ/g, 'month'],
    [/\b(?:this week|weekly|is hafte|iss hafte)\b|इस हफ्ते|या आठवड्यात|இந்த வாரம்|ਇਸ ਹਫ਼ਤੇ/g, 'week'],
    [/\b(?:all time|overall|ab tak|poora history)\b/g, 'all'],
    [/\b(?:yesterday|yesterdays|kal)\b|बीते कल/g, 'yesterday'],
    [/\b(?:today|todays|daily|aaj)\b|आज|ਅੱਜ|இன்று/g, 'day'],
  ];
  const periods = [];
  let out = q;
  for (const [pattern, period] of markers) {
    out = out.replace(pattern, () => { periods.push(period); return ' '; });
  }
  return { q: out, periods };
}

function interpret(question, customers, selected, today, context = null) {
  let rawNorm = normal(question);
  // Strip optional leading wake address ("bahi ", "hey bahi ", "munim ") when followed by rest of query
  rawNorm = rawNorm.replace(/^(?:hey |hi |ok |ji )?(?:bahi|बही|ਬਹੀ|பஹி|munim)\s+/u, '');
  let q = ' ' + rawNorm + ' ', customerId = selected || null;
  for (const c of [...customers].sort((a, b) => b.name.length - a.name.length)) {
    const name = normal(c.name), forms = [' ' + name + ' ', ' ' + name + 's '];
    if (!name || !forms.some(f => q.includes(f))) continue;
    const matches = customers.filter(x => normal(x.name) === name);
    if ((selected && !matches.some(x => x.id === selected)) || (matches.length > 1 && !selected)) {
      return { clarify: 'Choose the intended customer, then ask the question again.' };
    }
    customerId = selected || c.id;
    for (const form of forms) q = q.replaceAll(form, ' customer ');
    break;
  }

  const extracted = extractPeriod(q);
  q = extracted.q;
  const periods = extracted.periods;

  // Guard against future/unsupported period markers like "next year" or "next month"
  if (/\bnext\s+(?:week|month|year)\b|अगले\s+(?:साल|महीने|हफ्ते)/u.test(q)) {
    return { clarify: 'Choose a customer if needed. Ask about outstanding credit, collections, overdue accounts, profit, expenses, stock warnings, or a daily or monthly summary.' };
  }

  q = q.trim()
    .replace(/^(?:please |pls |zara |ek baar |aur |and |what about |about |unme se |inme se )+/g, '')
    .replace(/^(?:show (?:me )?|give me |tell me |list |what (?:are|is) |whats |batao |bata |dikhao )/, '')
    .replace(/^(?:a |an |the |my |ka |ki |ke |को |का |की |के )+/u, '')
    .replace(/(?:\s+(?:for|in|on|ka|ki|ke|do|batao|bata|dikhao|please|दो|बताओ|दिखाओ))+\s*$/gu, '')
    .replace(/^(?:aur|and|what about|about|ka|ki|ke)\s*$/u, '')
    .replace(/\s+/g, ' ').trim();

  let intent = templates.find(([, re]) => re.test(q))?.[0];

  // Follow-up resolution when prior Brain context exists and query is a short modifier
  if (!intent && context?.lastIntent && !WRITE_LIKE.test(rawNorm)) {
    if (!q && periods.length === 1 && !customerId) {
      intent = context.lastIntent;
    } else if ((q === 'customer' || q === 'about customer' || q === 'aur customer') && customerId) {
      intent = ['collections', 'summary', 'outstanding', 'overdue', 'activity'].includes(context.lastIntent)
        ? context.lastIntent
        : 'summary';
    } else if (/^(?:details?|aur batao|breakdown|detail dikhao|kyun|why)$/u.test(q)) {
      intent = context.lastIntent === 'health' ? 'morning_brief'
        : context.lastIntent === 'profit' ? 'expenses'
          : context.lastIntent === 'outstanding' ? 'overdue'
            : context.lastIntent;
    } else if (/^(?:unme se )?(?:sabse zyada|highest|top)(?: kiska(?: hai)?)?$/u.test(q)) {
      intent = context.lastIntent === 'sales' ? 'top_products' : 'outstanding';
    }
  }

  if (!intent || periods.length > 1) {
    return { clarify: 'Choose a customer if needed. Ask about business health, morning update, profit, expenses, top products, low stock, outstanding credit, collections, overdue accounts, customer activity, unusual transactions, or a daily or monthly summary.' };
  }

  const defaultPeriod = {
    activity: 'month',
    unusual: 'month',
    profit: 'month',
    expenses: 'month',
    cashflow: 'month',
    top_products: 'month',
    trends: 'week',
  }[intent] || 'day';
  const period = periods[0] || (context?.lastIntent === intent && !periods.length && !customerId && ['profit', 'expenses', 'cashflow', 'top_products', 'collections', 'summary'].includes(intent) ? (context.period || defaultPeriod) : defaultPeriod);

  if (intent === 'sales' && customerId) {
    return { clarify: 'Ask for recorded shop cash sales without selecting a specific customer.' };
  }
  if (['outstanding', 'overdue', 'low_stock'].includes(intent) && period !== 'day') {
    return { clarify: 'Outstanding, overdue, and stock levels are available for the current ledger. Use a period summary for historical activity.' };
  }
  if (['profit', 'expenses', 'cashflow', 'top_products', 'health', 'morning_brief'].includes(intent) && customerId) {
    return { clarify: 'Shop-wide profit, expenses, stock, and business health cannot be filtered to a single customer. Clear the customer filter or ask for that customer’s summary.' };
  }

  const bounds = brain.periodBounds(period, today);
  return { intent, period, customerId, from: bounds.from || iso(today), to: bounds.to, rawFrom: bounds.from };
}

function evidencePage(result, inputPage) {
  const page = inputPage ?? 1;
  result.totalRows = result.evidence.length;
  v.check(Number.isSafeInteger(page) && page >= 1, 'Invalid evidence page.');
  result.pages = Math.max(1, Math.ceil(result.totalRows / 40));
  result.page = Math.min(page, result.pages);
  result.evidence = result.evidence.slice((result.page - 1) * 40, result.page * 40);
  return result;
}

function insights(store, body, today = istToday()) {
  const question = v.string(body.question, 'business question', 300);
  const requestedLang = typeof body.lang === 'string' ? body.lang : '';
  const lang = requestedLang && ['hinglish', 'hi', 'en', 'pa', 'mr', 'ta'].includes(requestedLang)
    ? requestedLang
    : brain.detectQueryLang(question);

  return store.atomic(() => {
    const customers = store.customers(), names = new Map(customers.map(c => [c.id, c.name]));
    if (body.customerId) store.requiredCustomer(body.customerId);
    const query = interpret(question, customers, body.customerId, today, body.context || null);
    if (query.clarify) return { ok: true, lang, ...query };

    const { intent, period, customerId, from, to, rawFrom } = query;
    const products = store.commerce.products();
    const events = store.commerce.events();
    const entries = store.entries(customerId);
    const journal = store.journal(entries);
    const activeEntries = entries.filter(e => !e.voided);
    const activeDays = new Set([
      ...store.entries().filter(e => !e.voided).map(e => dayOf(e.ts)),
      ...events.map(e => dayOf(e.ts)),
    ]).size;

    const dataAvailability = {
      hasCustomers: customers.length > 0,
      hasEntries: store.entries().some(e => !e.voided),
      hasProducts: products.length > 0,
      hasSales: events.some(e => e.data.kind === 'sale'),
      hasExpenses: events.some(e => e.data.kind === 'expense'),
      activeDays,
      sufficientHistory: activeDays >= 3,
    };

    const result = {
      ok: true,
      intent,
      period,
      from,
      to,
      revision: store.revision,
      customer: customerId ? names.get(customerId) : null,
      lang,
      metrics: [],
      evidence: [],
      observations: [],
      actions: [],
      dataAvailability,
      chart: null,
    };

    const line = (e, detail, amount = e.amount) => ({
      reference: e.id, customerId: e.customerId, name: names.get(e.customerId), date: dayOf(e.ts), amount, detail,
    });

    const extra = {};

    if (intent === 'morning_brief' || intent === 'health') {
      const m = brain.buildMorningIntelligence(store, today, lang).morning;
      extra.morning = m;
      const sc = m.sections.salesAndCollections, ud = m.sections.outstandingUdhaar, ov = m.sections.overdueCustomers, ex = m.sections.expenses, st = m.sections.stockWarnings;
      result.from = intent === 'health' ? m.monthFrom : m.day;
      result.to = m.day;
      result.metrics = [
        metric(intent === 'health' ? 'Monthly collections' : 'Today’s collections', intent === 'health' ? sc.monthCollections : sc.todayCollections),
        metric('Outstanding udhaar', ud.totalOutstanding),
        metric('Overdue credit', ov.overdueTotal),
        ex.monthProfit != null
          ? metric('Monthly trading profit', ex.monthProfit)
          : metric(intent === 'health' ? 'Monthly cash sales' : 'Today’s cash sales', intent === 'health' ? sc.monthSales : sc.todaySales),
      ];
      result.formula = 'Combined deterministic audit of SQLite customer balances (FIFO allocation), overdue installments, cash sales, FIFO COGS, expenses, and product stock thresholds (IST).';
      result.observations = m.observations;
      result.actions = m.recommendedActions;
      result.chart = {
        kind: 'trend',
        title: '7-day shop flow',
        items: m.sections.trends.series7d,
      };
      if (intent === 'morning_brief') result.morning = m;
      result.evidence = [
        ...ov.customers.slice(0, 8).map(c => ({ reference: c.id, customerId: c.id, name: c.name, date: c.overdueSince, amount: c.overdue, detail: `Overdue ${c.overdueDays}d` })),
        ...st.items.slice(0, 6).map(i => ({ reference: i.id, name: i.name, date: m.day, amount: null, detail: `Low stock: ${i.onHand}/${i.threshold} ${i.unit}` })),
        ...sc.evidence.slice(0, 6),
      ];
    } else if (intent === 'profit' || intent === 'expenses' || intent === 'cashflow') {
      const commerce = brain.commerceRange(events, journal, rawFrom, to);
      extra.commerce = commerce;
      if (intent === 'profit') {
        result.metrics = [
          metric('Trading profit', commerce.profit == null ? null : commerce.profit, commerce.profit == null ? 'unavailable' : 'INR'),
          metric('Cash sales', commerce.sales),
          metric('FIFO stock cost', commerce.saleCost),
          metric('Paid expenses', commerce.expenses),
        ];
        result.formula = 'Trading profit equals recorded cash sales minus FIFO cost of sold inventory, stock write-offs, and paid expenses. Uncosted outgoing stock makes profit unavailable.';
        result.evidence = [
          ...commerce.saleRows.slice(-20).reverse().map(e => ({ reference: e.id, name: 'Cash sale', date: dayOf(e.ts), amount: e.impact.cashIn, detail: `${e.data.quantity} × ${brain.fmt(e.data.unitPrice)}${e.impact.cost == null ? ' (cost unknown)' : ` · cost ${brain.fmt(e.impact.cost)}`}` })),
          ...commerce.expenseRows.slice(-20).reverse().map(e => ({ reference: e.id, name: e.data.note || 'Expense', date: dayOf(e.ts), amount: e.impact.cashOut, detail: 'Paid expense' })),
        ];
        if (commerce.missingCost.length > 0) {
          result.observations.push({ id: 'missing-cost', priority: 'high', title: `${commerce.missingCost.length} outgoing stock movement(s) lack unit cost`, detail: 'Trading profit is withheld until cost is known.', metric: 'Unavailable' });
        }
      } else if (intent === 'expenses') {
        const sortedExpenses = [...commerce.expenseRows].sort((a, b) => b.impact.cashOut - a.impact.cashOut);
        extra.topExpense = sortedExpenses[0] || null;
        result.metrics = [
          metric('Paid expenses', commerce.expenses),
          metric('Expense entries', commerce.expenseCount, 'count'),
          metric('Paid stock purchases', commerce.purchases),
        ];
        result.formula = 'Sum all recorded cash expense events within the stated IST period.';
        result.evidence = sortedExpenses.map(e => ({ reference: e.id, name: e.data.note || 'Expense', date: dayOf(e.ts), amount: e.impact.cashOut, detail: 'Paid expense' }));
        result.chart = sortedExpenses.length ? {
          kind: 'bars',
          title: 'Expenses breakdown',
          items: sortedExpenses.slice(0, 6).map(e => ({ label: e.data.note || 'Expense', value: e.impact.cashOut })),
        } : null;
      } else {
        result.metrics = [
          metric('Net cash flow', commerce.cashFlow),
          metric('Customer collections', commerce.collections),
          metric('Cash sales', commerce.sales),
          metric('Cash outflow (purchases + expenses)', brain.rupees(brain.paise(commerce.purchases) + brain.paise(commerce.expenses))),
        ];
        result.formula = 'Net recorded cash flow = customer collections + cash sales − paid purchases − paid expenses.';
        result.evidence = [
          ...commerce.collectionRows.slice(-15).reverse().map(e => line(e, 'Customer payment' + (e.reversal ? ' reversal' : ''))),
          ...commerce.saleRows.slice(-10).reverse().map(e => ({ reference: e.id, name: 'Cash sale', date: dayOf(e.ts), amount: e.impact.cashIn, detail: `${e.data.quantity} × ${brain.fmt(e.data.unitPrice)}` })),
          ...commerce.expenseRows.slice(-10).reverse().map(e => ({ reference: e.id, name: e.data.note || 'Expense', date: dayOf(e.ts), amount: e.impact.cashOut, detail: 'Expense outflow' })),
        ];
      }
    } else if (intent === 'top_products') {
      const productSales = brain.aggregateProductSales(products, events, rawFrom, to);
      extra.productSales = productSales;
      const top = productSales.ranked[0];
      result.metrics = [
        metric('Top seller revenue', top ? top.revenue : 0),
        metric('Units sold (top item)', top ? top.unitsSold : 0, top ? top.unit : 'units'),
        metric('Products sold in period', productSales.ranked.length, 'count'),
      ];
      result.formula = 'Aggregate cash sale events by product over the stated IST period and rank by revenue then quantity sold.';
      result.evidence = productSales.ranked.map(p => ({
        reference: p.productId,
        name: p.name,
        date: to,
        amount: p.revenue,
        detail: `${p.unitsSold} ${p.unit} sold (${p.saleCount} sale${p.saleCount === 1 ? '' : 's'}) · ${p.onHand} ${p.unit} left`,
      }));
      if (productSales.ranked.length) {
        result.chart = {
          kind: 'bars',
          title: 'Top selling products (₹)',
          items: productSales.ranked.slice(0, 6).map(p => ({ label: p.name, value: p.revenue, detail: `${p.unitsSold} ${p.unit}` })),
        };
      }
      const lowRanked = productSales.ranked.filter(p => p.low);
      if (lowRanked.length) {
        result.actions.push({ id: 'restock-top', priority: 'P1', title: `Restock fast-moving ${lowRanked[0].name}`, detail: `Selling well (${lowRanked[0].unitsSold} ${lowRanked[0].unit}) and only ${lowRanked[0].onHand} left.`, kind: 'restock', productId: lowRanked[0].productId });
      }
    } else if (intent === 'low_stock') {
      const lowItems = brain.lowStockList(products);
      extra.stock = { productsCount: products.length, items: lowItems };
      result.metrics = [
        metric('Low-stock alerts', lowItems.length, 'count'),
        metric('Out of stock', lowItems.filter(p => p.onHand === 0).length, 'count'),
        metric('Tracked products', products.length, 'count'),
      ];
      result.formula = 'List all products where current stock on hand is less than or equal to the configured reorder threshold.';
      result.evidence = lowItems.map(p => ({
        reference: p.id,
        name: p.name,
        date: to,
        amount: null,
        detail: `${p.onHand} ${p.unit} on hand (threshold ${p.threshold}${p.onHand === 0 ? ' · OUT OF STOCK' : ''})`,
      }));
      result.actions = lowItems.slice(0, 4).map(p => ({
        id: 'restock-' + p.id,
        priority: p.onHand === 0 ? 'P1' : 'P2',
        title: `Reorder ${p.name}`,
        detail: `${p.onHand} ${p.unit} left (threshold ${p.threshold}).`,
        kind: 'restock',
        productId: p.id,
      }));
    } else if (intent === 'sales') {
      if (period === 'day' || period === 'yesterday') {
        const report = store.commerce.report('day', to);
        result.metrics = [metric('Recorded cash sales', report.sales)];
        result.formula = 'Sum booked merchandise cash sales for this IST day using the quantity and selling price on each sale. Ledger collections settle earlier customer credit.';
        result.evidence = report.events.filter(e => e.data.kind === 'sale').map(e => ({
          reference: e.id, name: products.find(p => p.id === e.data.productId)?.name || 'Cash sale',
          date: dayOf(e.ts), amount: e.impact.cashIn, detail: e.data.quantity + ' × ₹' + e.data.unitPrice,
        }));
      } else {
        const commerce = brain.commerceRange(events, journal, rawFrom, to);
        result.metrics = [metric('Recorded cash sales', commerce.sales), metric('Sale transactions', commerce.saleCount, 'count')];
        result.formula = 'Sum booked merchandise cash sales in the stated IST period using quantity and selling price.';
        result.evidence = commerce.saleRows.map(e => ({
          reference: e.id, name: products.find(p => p.id === e.data.productId)?.name || 'Cash sale',
          date: dayOf(e.ts), amount: e.impact.cashIn, detail: e.data.quantity + ' × ₹' + e.data.unitPrice,
        }));
      }
    } else if (intent === 'outstanding' || intent === 'overdue') {
      let total = 0;
      const rows = store.snapshot(today).customers.filter(c => !customerId || c.id === customerId);
      const list = [];
      for (const c of rows) {
        const amount = intent === 'overdue' ? c.overdue : Math.max(0, c.balance);
        if (amount <= 0) continue;
        total += Math.round(amount * 100);
        list.push(c);
        result.evidence.push({
          reference: c.id, name: c.name, amount, date: c.overdueSince || c.nextDue,
          detail: intent === 'overdue'
            ? `Unpaid FIFO credit past due (${c.overdueDays}d overdue)`
            : 'Positive balance after posted payments',
          customerId: c.id,
        });
      }
      if (intent === 'overdue') {
        list.sort((a, b) => b.overdue - a.overdue || b.overdueDays - a.overdueDays);
        result.evidence.sort((a, b) => b.amount - a.amount);
        extra.overdueList = list;
        result.actions = list.slice(0, 3).map(c => ({
          id: 'remind-' + c.id, priority: 'P1', title: `Remind ${c.name}`, detail: `${brain.fmt(c.overdue)} overdue (${c.overdueDays}d).`, kind: 'remind', customerId: c.id, customerName: c.name,
        }));
      } else if (list.length) {
        result.chart = {
          kind: 'bars',
          title: 'Top outstanding accounts',
          items: list.slice(0, 6).map(c => ({ label: c.name, value: c.balance })),
        };
      }
      extra.topCustomer = list[0] || null;
      result.formula = intent === 'overdue'
        ? 'Allocate posted payments to the oldest credits. Sum the unpaid portions with due dates before today (IST).'
        : 'For each customer subtract posted payments from posted credit, then sum positive balances.';
      result.metrics = [metric(intent === 'overdue' ? 'Overdue credit' : 'Outstanding credit', display(total)), metric('Accounts included', result.evidence.length, 'count')];
    } else if (intent === 'collections' || intent === 'summary') {
      const lines = journal.filter(e => (!rawFrom || dayOf(e.ts) >= rawFrom) && dayOf(e.ts) <= to);
      let credit = 0, pay = 0;
      for (const e of lines) {
        if (e.type === 'payment') pay += cents(e); else credit += cents(e);
        if (intent === 'summary' || e.type === 'payment') result.evidence.push(line(e, (e.type === 'payment' ? 'Payment' : 'Credit') + (e.reversal ? ' reversal' : '')));
      }
      result.formula = intent === 'collections'
        ? 'Sum booked payments in the stated IST period, including signed payment reversals.'
        : 'Sum signed credits and payments in the stated IST period. Change in receivables equals credit minus payments.';
      // Keep exact metrics[0..2] order for test/insights.test.js compatibility!
      result.metrics = intent === 'collections'
        ? [metric('Net collections', display(pay))]
        : [metric('Credit issued', display(credit)), metric('Net collections', display(pay)), metric('Change in receivables', display(credit - pay))];
      if (intent === 'summary' && !customerId) {
        const commerce = brain.commerceRange(events, journal, rawFrom, to);
        if (commerce.saleCount > 0 || commerce.expenseCount > 0) {
          result.observations.push({
            id: 'commerce-note',
            priority: 'info',
            title: `Cash sales ${brain.fmt(commerce.sales)} · Paid expenses ${brain.fmt(commerce.expenses)}`,
            detail: commerce.profit == null ? 'Trading profit unavailable (uncosted stock lots).' : `Trading profit ${brain.fmt(commerce.profit)}.`,
            metric: commerce.profit == null ? 'N/A' : brain.fmt(commerce.profit),
          });
        }
      }
    } else if (intent === 'activity') {
      const counts = new Map();
      for (const e of activeEntries.filter(e => (!rawFrom || dayOf(e.ts) >= rawFrom) && dayOf(e.ts) <= to)) {
        counts.set(e.customerId, (counts.get(e.customerId) || 0) + 1);
      }
      for (const [id, count] of [...counts].sort((a, b) => b[1] - a[1])) {
        result.evidence.push({ reference: id, customerId: id, name: names.get(id), detail: count + ' posted entries', count });
      }
      result.formula = 'Count active credit and payment entries booked per customer in the stated IST period. Rank by entry count.';
      result.metrics = [metric('Active customers', counts.size, 'count'), metric('Posted entries', [...counts.values()].reduce((a, b) => a + b, 0), 'count')];
    } else if (intent === 'trends') {
      const m = brain.buildMorningIntelligence(store, today, lang).morning;
      extra.trends = m.sections.trends;
      result.metrics = [
        metric('7-day collections', m.sections.trends.collections7d),
        metric('7-day credit issued', m.sections.trends.credit7d),
        metric('7-day cash sales', m.sections.trends.sales7d),
        metric('7-day expenses', m.sections.trends.expenses7d),
      ];
      result.formula = 'Daily buckets over the last 7 IST days combining signed ledger entries and recorded merchandise sales/expenses.';
      result.chart = { kind: 'trend', title: '7-day trend', items: m.sections.trends.series7d };
      result.evidence = m.sections.trends.series7d.map(b => ({
        reference: b.day, name: b.day, date: b.day, amount: b.payment,
        detail: `Credit ${brain.fmt(b.credit)} · Collections ${brain.fmt(b.payment)} · Sales ${brain.fmt(b.sales)} · Expenses ${brain.fmt(b.expenses)}`,
      }));
    } else {
      const flags = brain.detectUnusual(entries, names, rawFrom, to);
      result.evidence = flags;
      result.formula = 'Flag matching active entries within 120 seconds, and amounts at least three times the median of the previous five entries of that type in this scope. A flag is a review prompt.';
      result.metrics = [metric('Review flags', result.evidence.length, 'count')];
    }

    const explanation = brain.buildBrainExplanation(intent, {
      from: result.from,
      to: result.to,
      period,
      customer: result.customer,
      metrics: result.metrics,
      dataAvailability,
      extra,
    }, lang);

    const topOverdue = extra.overdueList?.[0] || extra.morning?.sections?.overdueCustomers?.customers?.[0] || null;
    result.answer = explanation.answer;
    result.spoken = explanation.spoken;
    result.followUps = brain.suggestedFollowUps(intent, lang, { topCustomerName: extra.topCustomer?.name || topOverdue?.name });
    result.context = {
      lastIntent: intent,
      period,
      from: result.from,
      to: result.to,
      customerId: customerId || null,
      customerName: result.customer || null,
      topCustomerId: extra.topCustomer?.id || null,
      topCustomerName: extra.topCustomer?.name || null,
      topOverdueId: topOverdue?.id || null,
      topOverdueName: topOverdue?.name || null,
    };

    return evidencePage(result, body.page);
  }, true);
}

module.exports = { insights, interpret };
