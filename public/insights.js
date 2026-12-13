import { icon } from './icons.js';
import { remind } from './accounts.js';
import { createCounterSpeech } from './counter-speech.js';
import { S, el, button, field, select, form, api, money, title, table, link, tag, notify, empty } from './components.js';

const svgNS = 'http://www.w3.org/2000/svg';
const g = (tagName, attrs, text) => {
  const n = document.createElementNS(svgNS, tagName);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};

function brainChart(chart) {
  if (!chart?.items?.length) return null;
  if (chart.kind === 'bars') {
    const max = Math.max(1, ...chart.items.map(i => Math.abs(i.value || 0)));
    return el('div', { class: 'brain-bars' },
      el('strong', { class: 'brain-chart-title' }, chart.title),
      chart.items.map(item => {
        const pct = Math.max(4, Math.round((Math.abs(item.value || 0) / max) * 100));
        return el('div', { class: 'brain-bar-row' },
          el('div', { class: 'brain-bar-meta' }, el('span', {}, item.label), el('strong', {}, money(item.value) + (item.detail ? ' · ' + item.detail : ''))),
          el('div', { class: 'brain-bar-track' }, el('div', { class: 'brain-bar-fill', style: `width:${pct}%` }))
        );
      })
    );
  }
  if (chart.kind === 'trend') {
    const series = chart.items;
    const svg = g('svg', { viewBox: '0 0 540 130', class: 'chart', role: 'img', 'aria-label': chart.title });
    const values=series.flatMap(d => [d.payment || 0, d.credit || 0, d.sales || 0]),negative=values.some(n=>n<0);
    const max = Math.max(1, ...values.map(Math.abs));
    const baseY = negative?63:104, h = negative?41:82, spacing = 70, xStart = 38;
    svg.append(g('line',{x1:30,y1:baseY,x2:520,y2:baseY,class:'chart-grid'}));
    series.forEach((d, i) => {
      const x = xStart + i * spacing;
      [['payment', 'bar-payment'], ['credit', 'bar-credit'], ['sales', 'bar-sales']].forEach(([k, cls], j) => {
        const bh = (h * (d[k] || 0)) / max;
        const rect = g('rect', { x: x + j * 13, y: baseY - Math.max(0,bh), width: 10, height: Math.abs(bh), rx: 3, class: cls });
        rect.append(g('title', {}, `${d.day} · ${k}: ${money(d[k] || 0)}`));
        svg.append(rect);
      });
      svg.append(g('text', { x: x + 18, y: 122, 'text-anchor': 'middle', class: 'chart-label' }, d.day.slice(5)));
    });
    return el('div', { class: 'brain-chart-wrap' }, el('strong', { class: 'brain-chart-title' }, chart.title), svg);
  }
  return null;
}

export function insightsPage() {
  const question = el('input', { required: true, maxLength: 300, placeholder: 'Ask Bahi: "Is mahine kitna profit hua?" or "Kaunse customers overdue hain?"' });
  const who = select([['', 'All customers'], ...S.data.customers.map(c => [c.id, c.name])], '');
  const answer = el('section', { class: 'panel stack brain-answer', 'aria-live': 'polite' });
  answer.hidden = true;
  let serial = 0;
  let brainContext = null;
  let alive=true,speech;
  const identity={shopId:S.config.shopId,epoch:S.config.epoch};

  const micBtn = button('Speak', () => {
    if(['listening','starting'].includes(speech.state))speech.endTurn();else speech.start();
  }, 'secondary', 'mic');
  speech=createCounterSpeech({locale:()=>(S.config.lang || 'hi')+'-IN',
    onState:state=>{if(!alive)return;micBtn.textContent=state==='listening'?'Finish speaking':state==='thinking'?'Thinking…':'Speak';micBtn.disabled=state==='thinking';micBtn.setAttribute('aria-pressed',String(state==='listening'));},
    onTranscript:()=>{},onMessage:text=>{if(alive && text){notify(text,true);question.focus();}},
    onTurn:text=>{question.value=text;return ask();},onSuspend:()=>{brainContext=null;}
  });

  async function ask(page = 1, request = { question: question.value, customerId: who.value }) {
    if (!alive || !String(request.question || '').trim()) return;
    const id = ++serial;
    answer.hidden = false;
    answer.setAttribute('aria-busy','true');answer.replaceChildren(el('p',{class:'loading'},'Checking your shop records…'));
    let r;
    try{r=await api('insights', { ...request, ...identity, page, context: brainContext });}
    catch(e){if(alive && id===serial)answer.replaceChildren(empty('Could not load this answer',e.message,button('Retry question',()=>ask(page,request),'secondary')));return;}
    finally{if(alive && id===serial)answer.setAttribute('aria-busy','false');}
    if (!alive || id !== serial) return;
    if (r.clarify) {
      answer.replaceChildren(
        el('div', { class: 'brain-clarify' }, el('strong', {}, 'Need a bit more detail'), el('p', {}, r.clarify))
      );
      return;
    }
    if (r.context) brainContext = r.context;

    const prev = button('Previous', () => ask(r.page - 1, request), 'secondary'), next = button('Next', () => ask(r.page + 1, request), 'secondary');
    prev.disabled = r.page === 1;
    next.disabled = r.page === r.pages;

    const speakAnswer = button('Read aloud', () => speech.say(r.spoken || r.answer || '',r.lang || 'hi'), 'secondary small', 'sound');
    const chartNode = brainChart(r.chart);

    const obsNode = r.observations?.length > 0 && el('div', { class: 'insight-list' },
      r.observations.map(o => el('div', { class: 'insight-item priority-' + (o.priority || 'info') },
        el('div', { class: 'insight-item-head' }, tag((o.priority || 'info').toUpperCase(), o.priority === 'high' ? 'late' : o.priority === 'medium' ? 'amber' : 'green'), el('strong', {}, o.title)),
        el('p', { class: 'muted' }, o.detail)
      ))
    );

    const actionsNode = r.actions?.length > 0 && el('div', { class: 'actions' },
      r.actions.map(a => {
        if (a.kind === 'remind' && a.customerId) return button('Remind ' + a.customerName, () => remind(a.customerId), 'primary small', 'bell');
        if (a.kind === 'restock' || a.kind === 'open_business') return link(a.title, 'business', 'secondary small');
        return null;
      })
    );

    const followUpsNode = r.followUps?.length > 0 && el('div', { class: 'brain-followups' },
      el('small', { class: 'muted' }, 'Ask a follow-up:'),
      el('div', { class: 'actions' }, r.followUps.map(f => button(f, () => { question.value = f; return ask(1, { question: f, customerId: '' }); }, 'secondary small')))
    );

    const metricValue = m => {
      if (m.value == null || m.unit === 'unavailable') return 'Unavailable';
      if (m.unit === 'INR') return money(m.value);
      return String(m.value) + (m.unit && m.unit !== 'count' ? ' ' + m.unit : '');
    };

    answer.replaceChildren(
      el('div', { class: 'brain-head' },
        el('div', {}, el('h2', {}, r.customer || 'Your business insight'), el('p', { class: 'muted' }, r.from + ' – ' + r.to + ' IST · Ledger revision ' + r.revision),tag('Calculated from shop records','green')),
        el('div', { class: 'actions' }, speakAnswer, r.intent === 'morning_brief' && link('Open Morning Intelligence', 'morning', 'primary small', 'sparkles'))
      ),
      r.answer && el('div', { class: 'brain-narrative' }, el('p', { lang: r.lang === 'hinglish' ? 'hi-Latn' : (r.lang || 'en') }, r.answer)),
      el('div', { class: 'report-metrics' }, r.metrics.map(m => el('div', {}, el('small', {}, m.label), el('strong', {}, metricValue(m))))),
      chartNode,
      obsNode,
      actionsNode,
      followUpsNode,
      el('p', { class: 'muted' }, r.formula),
      el('h3', {}, 'Supporting records'),
      r.totalRows
        ? table(['Account / Item', 'Calculation', 'Amount', 'Reference'], r.evidence.map(e => el('tr', {},
          el('td', {}, e.customerId ? link(e.name, 'customer/' + e.customerId) : (e.name || '—')),
          el('td', {}, e.detail),
          el('td', { class: 'currency' }, e.amount == null ? '—' : money(e.amount)),
          el('td', {}, e.reference)
        )))
        : el('p', {}, 'No matching ledger records.'),
      el('div', { class: 'actions' }, r.pages > 1 ? [prev, el('span', {}, r.page + ' / ' + r.pages), next] : [])
    );
  }

  const samples = [
    'Outstanding credit',
    'Bahi, mera business kaisa chal raha hai?',
    'Bahi, aaj ka complete business update do.',
    'Is mahine kitna profit hua?',
    'Kaunse customers overdue hain?',
    'Sabse zyada bikne wala product kaunsa hai?',
    'Kaunsa stock jaldi khatam hone wala hai?',
    'Collections today',
    'Monthly summary',
    'Unusual transactions this month',
  ];

  const askForm = form([field('Business question', question), field('Customer scope', who)], 'Ask assistant', () => ask());
  askForm.querySelector('.form-actions').prepend(micBtn);

  if (S.pendingInsightQuestion) {
    const q = S.pendingInsightQuestion;
    S.pendingInsightQuestion = null;
    question.value = q;
    queueMicrotask(() => { if(alive)ask(1, { question: q, customerId: '' }).catch(e => {if(alive)notify(e.message, true);}); });
  }

  const node=el('div', { class: 'stack' },
    title('Business assistant', 'Ask about your shop. Every answer includes the period, calculation and supporting records.', link('Morning Intelligence', 'morning', 'secondary', 'sparkles')),
    el('section', { class: 'panel stack' },
      askForm,
      el('div', { class: 'actions' }, samples.slice(0,4).map(s => button(s, () => { question.value = s; return ask(); }, 'secondary small'))),
      el('details',{class:'question-examples'},el('summary',{},'More questions'),el('div',{class:'actions'},samples.slice(4).map(s=>button(s,()=>{question.value=s;return ask();},'secondary small'))))
    ),
    answer
  );
  return {node,dispose(){alive=false;serial++;brainContext=null;speech.dispose();}};
}
