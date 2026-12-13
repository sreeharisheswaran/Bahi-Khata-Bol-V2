import { icon } from './icons.js';
import { remind } from './accounts.js';
import { languageChoices } from './counter-copy.js';
import { S, el, button, link, select, title, panelHead, money, dateLabel, table, tag, empty, api, read, write, notify } from './components.js';

const svgNS = 'http://www.w3.org/2000/svg';
const g = (tagName, attrs, text) => {
  const n = document.createElementNS(svgNS, tagName);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};

function priorityTag(priority, labels = {}) {
  const p = String(priority || 'info').toLowerCase();
  if (p === 'high' || p === 'critical' || p === 'p1') return tag(labels[p] || p.toUpperCase(), 'late');
  if (p === 'medium' || p === 'warning' || p === 'p2') return tag(labels[p] || p.toUpperCase(), 'amber');
  if (p === 'clear' || p === 'healthy') return tag(labels[p] || 'Clear', 'green');
  if (p === 'untracked') return tag(labels[p] || 'Not tracked', 'neutral');
  return tag(labels[p] || 'Insight', 'violet');
}

function trendsChart(series) {
  const svg = g('svg', { viewBox: '0 0 620 185', class: 'chart morning-chart', role: 'img', 'aria-label': '7-day collections, credit, sales and expenses' });
  const vals = series.flatMap(d => [d.credit, d.payment, d.sales, d.expenses]).map(n => n || 0);
  const negative=vals.some(n=>n<0);
  const max = Math.max(1, ...vals.map(Math.abs));
  const mag = 10 ** Math.floor(Math.log10(max));
  const scale = [1, 2, 4, 5, 10].map(x => x * mag).find(x => x >= max) || max;
  const plotLeft = 48, baseY = negative?89:148, height = negative?59:118, spacing = 78;

  for (const frac of negative?[-1,0,1]:[0, 0.5, 1]) {
    const y = baseY - frac * height;
    svg.append(
      g('line', { x1: plotLeft, y1: y, x2: 608, y2: y, class: 'chart-grid' }),
      g('text', { x: 42, y: y + 4, 'text-anchor': 'end', class: 'chart-label' }, new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(frac * scale))
    );
  }

  series.forEach((d, i) => {
    const x0 = plotLeft + 16 + i * spacing;
    const keys = [
      ['payment', 'bar-payment', 'Collections'],
      ['credit', 'bar-credit', 'Credit'],
      ['sales', 'bar-sales', 'Cash sales'],
      ['expenses', 'bar-expenses', 'Expenses'],
    ];
    keys.forEach(([k, cls, label], j) => {
      const val = d[k] || 0;
      const h = (height * val) / scale;
      const bar = g('rect', { x: x0 + j * 11, y: baseY - Math.max(0,h), width: 9, height: Math.abs(h), rx: 3, class: cls });
      bar.append(g('title', {}, `${d.day} · ${label}: ${money(val)}`));
      svg.append(bar);
    });
    svg.append(g('text', { x: x0 + 21, y: 170, 'text-anchor': 'middle', class: 'chart-label' }, dateLabel(d.day, { weekday: 'short' })));
  });

  if (vals.every(v => v === 0)) {
    svg.append(g('text', { x: 325, y: 84, 'text-anchor': 'middle', class: 'chart-empty' }, 'No transactions or sales recorded in the last 7 days'));
  }
  return svg;
}

export async function morningPage() {
  let lang = read('bol-morning-lang', S.config.lang || 'hinglish');
  if (!languageChoices.some(([k]) => k === lang)) lang = 'hinglish';
  let speaking = false;
  let activeUtterance = null;
  let alive = true;
  let loadSequence = 0;

  const stopSpeech = () => {
    speaking = false;
    if (activeUtterance) { activeUtterance.onend = activeUtterance.onerror = null; activeUtterance = null; }
    window.speechSynthesis?.cancel?.();
  };

  const root = el('div', { class: 'stack morning-page' });
  const body = el('div', { class: 'stack', 'aria-live': 'polite' }, el('p', { class: 'loading' }, 'Preparing Morning Intelligence…'));
  const langSelect = select(languageChoices, lang);
  langSelect.setAttribute('aria-label', 'Briefing language');

  const dateBadge = el('span', { class: 'range' }, icon('calendar', 14), dateLabel(S.data?.today || new Date(), { weekday: 'short', day: 'numeric', month: 'short' }));
  const speakBtn = button('Hear briefing', () => {}, 'morning-player-btn');
  const playerWave = el('div', { class: 'morning-player-wave', 'aria-hidden': 'true' },
    el('span'), el('span'), el('span'), el('span'), el('span'), el('span'));
  const playerBar = el('div', { class: 'morning-player' },
    el('div', { class: 'morning-player-left' },
      el('span', { class: 'morning-player-icon' }, icon('play', 16)),
      el('div', { class: 'morning-player-copy' }, speakBtn, el('small', { class: 'morning-player-sub' }, 'Listen in your selected language'))
    ),
    playerWave
  );
  const refreshBtn = button('Refresh', () => load(), 'secondary');

  function updateSpeakBtn(spokenText) {
    speakBtn.textContent = speaking ? 'Stop briefing' : 'Hear briefing';
    playerBar.classList.toggle('speaking-active', speaking);
    playerBar.querySelector('.morning-player-icon').replaceChildren(icon(speaking ? 'stop' : 'play', 16));
    speakBtn.onclick = () => {
      if (speaking) {
        stopSpeech();
        updateSpeakBtn(spokenText);
        return;
      }
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        notify('Voice synthesis is unavailable in this browser. Read the briefing card below.', true);
        return;
      }
      stopSpeech();
      const u = new window.SpeechSynthesisUtterance(spokenText);
      const tagCode = (lang === 'hinglish' ? 'hi' : lang) + '-IN';
      u.lang = tagCode;
      const voices = window.speechSynthesis.getVoices?.() || [];
      u.voice = voices.find(v => v.lang?.toLowerCase() === tagCode.toLowerCase()) ||
        voices.find(v => v.lang?.toLowerCase().startsWith(tagCode.slice(0, 2))) || null;
      speaking = true;
      activeUtterance = u;
      updateSpeakBtn(spokenText);
      const finish = () => {
        if (activeUtterance !== u) return;
        speaking = false;
        activeUtterance = null;
        if (alive) updateSpeakBtn(spokenText);
      };
      u.onend = u.onerror = finish;
      try { window.speechSynthesis.speak(u); } catch { finish(); notify('Could not start speech synthesis.', true); }
    };
  }

  async function load() {
    const sequence=++loadSequence;
    stopSpeech();
    speakBtn.disabled=true;
    body.setAttribute('aria-busy','true');
    body.replaceChildren(el('p', { class: 'loading' }, 'Analyzing live shop records…'));
    try {
      const data = await api('morning?' + new URLSearchParams({ lang }));
      if (!alive || sequence!==loadSequence) return;
      const m = data.morning;
      const s = m.sections;
      const sc = s.salesAndCollections;
      const ud = s.outstandingUdhaar;
      const ov = s.overdueCustomers;
      const ex = s.expenses;
      const st = s.stockWarnings;
      const trData = s.trends;

      updateSpeakBtn(m.spoken || m.narrative);

      const salesDelta = sc.salesDeltaPct == null ? 'No prior day sales comparison' : `${sc.salesDeltaPct >= 0 ? '+' : ''}${sc.salesDeltaPct}% vs kal`;
      const collDelta = sc.collectionsDeltaPct == null ? 'No prior day collections' : `${sc.collectionsDeltaPct >= 0 ? '+' : ''}${sc.collectionsDeltaPct}% vs kal`;

      // Screen 2 & Screen 6: 4 Pastel KPI Cards
      const kpiStrip = el('section', { class: 'metrics morning-kpis', 'aria-label': 'Morning summary metrics' },
        el('article', { class: 'metric tone-mint' },
          el('div', { class: 'metric-top' }, el('span', {}, 'Aaj ki bikri · Sales'), el('i', { class: 'tile-icon mint' }, icon('trend', 17))),
          el('strong', {}, sc.hasSalesData ? money(sc.todaySales) : money(0)),
          el('small', {}, sc.hasSalesData ? salesDelta : 'No cash product sales today'),
          sc.salesDeltaPct != null && el('span', { class: 'delta-pill' + (sc.salesDeltaPct < 0 ? ' down' : '') }, salesDelta)
        ),
        el('article', { class: 'metric tone-blue' },
          el('div', { class: 'metric-top' }, el('span', {}, 'Aaj ki vasooli · Collections'), el('i', { class: 'tile-icon blue' }, icon('collect', 17))),
          el('strong', {}, money(sc.todayCollections)),
          el('small', {}, `Credit issued today: ${money(sc.todayCredit)}`),
          sc.collectionsDeltaPct != null && el('span', { class: 'delta-pill' + (sc.collectionsDeltaPct < 0 ? ' down' : '') }, collDelta)
        ),
        el('article', { class: 'metric tone-rose' },
          el('div', { class: 'metric-top' }, el('span', {}, 'Kul udhaar · Outstanding'), el('i', { class: 'tile-icon rose' }, icon('wallet', 17))),
          el('strong', {}, money(ud.totalOutstanding)),
          el('small', {}, `${ud.owingCount} of ${ud.customerCount} customers · Close ${money(ud.yesterdayClosing)}`)
        ),
        el('article', { class: 'metric tone-lilac' },
          el('div', { class: 'metric-top' }, el('span', {}, 'Overdue customers'), el('i', { class: 'tile-icon lilac' }, icon('warning', 17))),
          el('strong', {}, String(ov.overdueCount)),
          el('small', {}, ov.overdueCount ? `${money(ov.overdueTotal)} overdue · ${ov.dueTodayCount} due today` : (ov.dueTodayCount ? `0 overdue · ${ov.dueTodayCount} due today` : 'All dated dues current'))
        )
      );

      // Bahi ka Saar (Key Insights) Card
      const saarBullets = [
        m.narrative,
        ...m.observations.slice(0, 3).map(o => `${o.title} — ${o.detail}`),
      ].filter((v, i, a) => v && a.indexOf(v) === i);

      const saarCard = el('section', { class: 'morning-saar' },
        el('div', { class: 'morning-saar-copy' },
          el('div', { class: 'morning-saar-title' }, icon('sparkles', 17), 'Bahi ka Saar (Key Insights)'),
          el('p', { class: 'morning-narrative', lang: lang === 'hinglish' ? 'hi-Latn' : lang }, m.narrative),
          saarBullets.length > 1 && el('ul', { class: 'morning-saar-list' }, saarBullets.slice(1).map(b => el('li', {}, b))),
          m.dataSufficiency.notices.length > 0 && el('div', { class: 'morning-honesty' },
            el('strong', {}, 'Data honesty check'),
            el('ul', {}, m.dataSufficiency.notices.map(n => el('li', {}, n)))
          )
        )
      );

      const cardSales = el('section', { class: 'panel stack' },
        panelHead('1. Sales & collections', 'Today vs yesterday and month-to-date', priorityTag(sc.priority, { info: 'Active', medium: 'Quiet day' })),
        el('div', { class: 'report-metrics morning-submetrics' },
          el('div', {}, el('small', {}, 'Today cash sales'), el('strong', {}, sc.hasSalesData ? money(sc.todaySales) : 'No sales data'), el('small', { class: 'muted' }, salesDelta)),
          el('div', {}, el('small', {}, 'Today collections'), el('strong', {}, money(sc.todayCollections)), el('small', { class: 'muted' }, collDelta)),
          el('div', {}, el('small', {}, 'Month cash sales'), el('strong', {}, money(sc.monthSales))),
          el('div', {}, el('small', {}, 'Month collections'), el('strong', {}, money(sc.monthCollections)))
        ),
        sc.evidence.length > 0
          ? table(['Date', 'Account / Type', 'Detail', 'Amount'], sc.evidence.map(e => el('tr', {},
            el('td', { class: 'nowrap' }, e.date),
            el('td', {}, e.customerId ? link(e.name, 'customer/' + e.customerId) : (e.name || 'Cash sale')),
            el('td', {}, e.detail),
            el('td', { class: 'currency' }, money(e.amount))
          )))
          : el('p', { class: 'muted' }, 'No cash sales or collections booked yet today.')
      );

      const cardUdhaar = el('section', { class: 'panel stack' },
        panelHead('2. Outstanding udhaar', 'Total receivables after FIFO settlement', priorityTag(ud.priority, { medium: ud.owingCount + ' owing', info: 'Clear' })),
        el('div', { class: 'report-metrics morning-submetrics' },
          el('div', {}, el('small', {}, 'Total outstanding'), el('strong', {}, money(ud.totalOutstanding))),
          el('div', {}, el('small', {}, 'Yesterday closing'), el('strong', {}, money(ud.yesterdayClosing))),
          el('div', {}, el('small', {}, 'Net change'), el('strong', {}, (ud.changeFromYesterday >= 0 ? '+' : '−') + money(Math.abs(ud.changeFromYesterday)))),
          el('div', {}, el('small', {}, 'Owing accounts'), el('strong', {}, String(ud.owingCount)))
        ),
        ud.topDebtors.length > 0
          ? table(['Customer', 'Balance', 'Overdue', ''], ud.topDebtors.map(c => el('tr', {},
            el('td', {}, link(c.name, 'customer/' + c.id)),
            el('td', { class: 'currency' }, money(c.balance)),
            el('td', {}, c.overdue > 0 ? tag(money(c.overdue) + ' (' + c.overdueDays + 'd)', 'late') : tag('Current', 'green')),
            el('td', {}, button('Remind', () => remind(c.id), 'secondary small'))
          )))
          : el('p', { class: 'muted' }, 'No customers currently carry a positive udhaar balance.')
      );

      const cardOverdue = el('section', { class: 'panel stack' },
        panelHead('3. Overdue customers', 'Unpaid FIFO installments past their due date', priorityTag(ov.priority, { high: 'Action needed', clear: 'All current' })),
        ov.customers.length > 0
          ? table(['Customer', 'Overdue', 'Days late', 'Since', ''], ov.customers.slice(0, 10).map(c => el('tr', {},
            el('td', {}, link(c.name, 'customer/' + c.id)),
            el('td', { class: 'currency' }, money(c.overdue)),
            el('td', {}, tag(c.overdueDays + 'd late', 'late')),
            el('td', { class: 'nowrap' }, c.overdueSince),
            el('td', {}, button('Prepare reminder', () => remind(c.id), 'primary small', 'bell'))
          )))
          : el('p', { class: 'muted' }, ov.dueTodayCount ? `${ov.dueTodayCount} account(s) are due today, and zero accounts are overdue.` : 'Zero overdue customers right now.')
      );

      const cardExpenses = el('section', { class: 'panel stack' },
        panelHead('4. Expenses & cash flow', 'Paid shop spending, purchases and trading result', priorityTag(ex.priority, { high: 'Negative P&L', medium: 'Cost incomplete', info: 'Tracked' })),
        el('div', { class: 'report-metrics morning-submetrics' },
          el('div', {}, el('small', {}, 'Today expenses'), el('strong', {}, ex.hasExpenseData ? money(ex.todayExpenses) : 'No expenses')),
          el('div', {}, el('small', {}, 'Month expenses'), el('strong', {}, money(ex.monthExpenses))),
          el('div', {}, el('small', {}, 'Month trading P&L'), el('strong', {}, ex.monthProfit == null ? 'Unavailable' : money(ex.monthProfit))),
          el('div', {}, el('small', {}, 'Month cash flow'), el('strong', {}, money(ex.monthCashFlow)))
        ),
        ex.recentExpenses.length > 0
          ? table(['Date', 'Expense note', 'Amount'], ex.recentExpenses.map(e => el('tr', {},
            el('td', { class: 'nowrap' }, e.date),
            el('td', {}, e.note),
            el('td', { class: 'currency' }, money(e.amount))
          )))
          : el('p', { class: 'muted' }, 'No expense entries recorded this month.')
      );

      const cardStock = el('section', { class: 'panel stack' },
        panelHead('5. Stock warnings', 'Items at or below reorder threshold', priorityTag(st.priority, { high: 'Out of stock', medium: 'Reorder soon', clear: 'Healthy', untracked: 'Not set up' })),
        !st.hasProducts
          ? el('div', { class: 'actions' }, el('p', { class: 'muted' }, 'No inventory products added yet.'), link('Open Stock & expenses', 'business', 'secondary small'))
          : st.items.length > 0
            ? [
              table(['Product', 'On hand', 'Threshold', 'Severity'], st.items.map(p => el('tr', {},
                el('td', {}, p.name),
                el('td', {}, p.onHand + ' ' + p.unit),
                el('td', {}, p.threshold + ' ' + p.unit),
                el('td', {}, p.onHand === 0 ? tag('Out of stock', 'late') : tag('Low stock', 'amber'))
              ))),
              el('div', { class: 'actions' }, link('Restock in Stock & expenses', 'business', 'secondary small'))
            ]
            : el('p', { class: 'muted' }, `All ${st.productsCount} products are above reorder thresholds.`)
      );

      const cardTrends = el('section', { class: 'panel stack' },
        panelHead('6. Business trends', trData.sufficientHistory ? '7-day receivables and merchandise flow' : 'Early activity snapshot (insufficient multi-day history)',
          priorityTag(trData.sufficientHistory ? 'info' : 'medium', { info: '7 days', medium: 'Limited history' })),
        el('div', { class: 'legend morning-legend' },
          el('span', {}, el('i', { class: 'payment-dot' }), 'Collections'),
          el('span', {}, el('i', { class: 'credit-dot' }), 'Credit'),
          el('span', {}, el('i', { class: 'sales-dot' }), 'Cash sales'),
          el('span', {}, el('i', { class: 'expense-dot' }), 'Expenses')
        ),
        trendsChart(trData.series7d),
        trData.topProductsMonth.length > 0 && el('p', { class: 'muted' }, 'Top month sellers: ' + trData.topProductsMonth.map(p => `${p.name} (${p.unitsSold} ${p.unit} · ${money(p.revenue)})`).join(', '))
      );

      const cardObservations = el('section', { class: 'panel stack' },
        panelHead('7. Important observations', 'Deterministic signals from your ledger and inventory'),
        m.observations.length > 0
          ? el('div', { class: 'insight-list' }, m.observations.map(o => el('article', { class: 'insight-item priority-' + o.priority },
            el('div', { class: 'insight-item-head' }, priorityTag(o.priority), el('strong', {}, o.title), o.metric && el('span', { class: 'insight-metric' }, o.metric)),
            el('p', { class: 'muted' }, o.detail)
          )))
          : el('p', { class: 'muted' }, 'Record transactions or stock movements to generate shop observations.')
      );

      const actionBtn = a => {
        if (a.kind === 'remind' && a.customerId) return button('Prepare reminder', () => remind(a.customerId), 'primary small', 'bell');
        if (a.kind === 'restock' || a.kind === 'open_business') return link('Open Stock & expenses', 'business', 'secondary small');
        if (a.kind === 'ask' && a.question) return button('Inspect in Assistant', () => { S.pendingInsightQuestion = a.question; location.hash = 'insights'; }, 'secondary small');
        return null;
      };

      const cardActions = el('section', { class: 'panel stack' },
        panelHead('8. Recommended actions', 'Prioritized next steps for the shopkeeper'),
        m.recommendedActions.length > 0
          ? el('div', { class: 'insight-list' }, m.recommendedActions.map(a => el('article', { class: 'insight-item priority-' + a.priority.toLowerCase() },
            el('div', { class: 'insight-item-head' }, priorityTag(a.priority), el('strong', {}, a.title)),
            el('p', { class: 'muted' }, a.detail),
            actionBtn(a)
          )))
          : el('p', { class: 'muted' }, 'Everything looks balanced. No urgent actions required today.')
      );

      const expandable=card=>el('details',{class:'panel morning-detail'},el('summary',{},card.querySelector('h2').textContent),card);
      body.replaceChildren(
        kpiStrip,
        saarCard,
        playerBar,
        cardTrends,
        el('div', { class: 'morning-grid' }, [cardSales, cardUdhaar, cardOverdue, cardExpenses, cardStock, cardObservations].map(expandable)),
        cardActions
      );
    } catch (e) {
      if (alive && sequence===loadSequence) body.replaceChildren(empty('Could not load Morning Intelligence', e.message, button('Retry', load, 'secondary')));
    } finally {
      if(alive && sequence===loadSequence){body.setAttribute('aria-busy','false');speakBtn.disabled=false;}
    }
  }

  langSelect.onchange = () => {
    lang = langSelect.value;
    write('bol-morning-lang', lang);
    load();
  };

  load();
  root.append(
    title('Morning Intelligence', 'Your daily briefing. What happened, what matters, and what to do next.', dateBadge, langSelect, refreshBtn),
    body
  );
  return {
    node: root,
    dispose() {
      alive = false;
      stopSpeech();
    },
  };
}
