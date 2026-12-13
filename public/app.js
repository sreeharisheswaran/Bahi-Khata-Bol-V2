import { icon } from './icons.js';
import { tr,deviceLanguage } from './language.js';
import { S,$,el,button,link,select,field,title,panelHead,empty,api,dialog,form,update,notify,dateLabel,money,initial,read,write,avatar,tag } from './components.js';
import { createVoice } from './voice.js';
import { customerForm,entryForm,entriesTable,customersPage,customerPage,transactionsPage,remindersPage,showReminder,remind } from './accounts.js';
import { reportsPage,settingsPage } from './reports.js';
import { vault,devicePage,localState,flush,connection,setupDevice } from './device.js';
import { insightsPage } from './insights.js';
import { businessPage } from './business.js';
import { morningPage } from './morning.js';
import { createCompanion } from './companion.js';

const primaryPages=[['counter','Home','home'],['overview','Dashboard','overview'],['customers','Customers','users'],['transactions','Transactions','ledger'],['business','Stock','shop'],['reports','Reports','report']];
const toolPages=[['morning','Daily briefing','sparkles'],['reminders','Reminders','bell'],['insights','Business assistant','pulse'],['device','Device outbox','download'],['settings','Settings','gear']];
const pageTitles={counter:'Counter Companion',overview:'Overview',morning:'Morning Intelligence',customers:'Customers',business:'Stock & expenses',reports:'Reports',transactions:'Transactions',reminders:'Reminders',insights:'Business assistant',voice:'Voice assistant',device:'Device outbox',settings:'Settings'};
let activeVoice=null,activeCounter=null,activeMorning=null,activeInsights=null,renderVersion=0,locked=false;
const svgNS='http://www.w3.org/2000/svg';
function graphic(tag,attrs,text) {const n=document.createElementNS(svgNS,tag);for(const [key,v] of Object.entries(attrs))n.setAttribute(key,v);if(text!=null)n.textContent=text;return n;}
function metrics() {
  const d=S.data,stats=[
    ['Outstanding credit',money(d.total),d.owingCount+' customers with dues','wallet','rose','tone-rose'],
    ['Today’s collections',money(d.todayCollections),'Payments received today','collect','mint','tone-mint'],
    ['Monthly collections',money(d.monthlyCollections),dateLabel(d.today,{month:'long',year:'numeric'}),'report','blue','tone-blue'],
    ['Customers',d.customerCount,d.overdueCount+' with overdue credit','users','lilac','tone-lilac'],
  ];
  return el('section',{class:'metrics','aria-label':'Shop metrics'},stats.map(([label,value,detail,symbol,tone,cardTone])=>el('article',{class:'metric '+cardTone},
    el('div',{class:'metric-top'},el('span',{},tr(label)),el('i',{class:'tile-icon '+tone},icon(symbol,17))),el('strong',{},value),el('small',{},detail))));
}
function areaTrendSvg(series,titleText) {
  const svg=graphic('svg',{viewBox:'0 0 560 172',class:'chart',role:'img','aria-label':titleText});
  const vals=series.map(d=>d.value||0),negative=vals.some(n=>n<0);
  const max=Math.max(1,...vals.map(Math.abs)),mag=10**Math.floor(Math.log10(max)),scale=[1,2,4,5,10].map(x=>x*mag).find(x=>x>=max)||max;
  const x0=46,x1=540,yBot=negative?79:140,h=negative?61:122;
  for(const frac of negative?[-1,0,1]:[0,.5,1]){
    const y=yBot-frac*h;
    svg.append(graphic('line',{x1:x0,y1:y,x2:x1,y2:y,class:'chart-grid'}),
      graphic('text',{x:x0-6,y:y+4,'text-anchor':'end',class:'chart-label'},new Intl.NumberFormat('en-IN',{notation:'compact',maximumFractionDigits:1}).format(frac*scale)));
  }
  const pts=series.map((d,i)=>({x:x0+18+(i*(x1-x0-36))/Math.max(1,series.length-1),y:yBot-(h*(d.value||0))/scale,d}));
  if(pts.length){
    let lineD='M'+pts[0].x+' '+pts[0].y;
    for(let i=1;i<pts.length;i++){const mx=(pts[i-1].x+pts[i].x)/2;lineD+=` C${mx} ${pts[i-1].y},${mx} ${pts[i].y},${pts[i].x} ${pts[i].y}`;}
    const areaD=`${lineD} L${pts.at(-1).x} ${yBot} L${pts[0].x} ${yBot} Z`;
    svg.append(graphic('path',{d:areaD,class:'area-fill'}),graphic('path',{d:lineD,class:'area-line'}));
    pts.forEach(p=>{
      const dot=graphic('circle',{cx:p.x,cy:p.y,r:4.2,class:'area-dot'});
      dot.append(graphic('title',{},`${p.d.day} · ${money(p.d.value||0)}`));
      svg.append(dot);
      svg.append(graphic('text',{x:p.x,y:164,'text-anchor':'middle',class:'chart-label'},dateLabel(p.d.day,{weekday:'short'})));
    });
  }
  if(vals.every(n=>n===0))svg.append(graphic('text',{x:290,y:80,'text-anchor':'middle',class:'chart-empty'},'No sales or collections in the last 7 days'));
  return svg;
}
function activity() {
  const trend=S.data.trend,svg=graphic('svg',{viewBox:'0 0 560 172',class:'chart',role:'img','aria-label':'Daily credit and collections over the last seven days'});
  const figures=trend.flatMap(b=>[b.credit,b.payment]),negative=figures.some(n=>n<0);
  const max=Math.max(1,...figures.map(Math.abs));
  const magnitude=10**Math.floor(Math.log10(max));
  const scale=[1,2,4,5,10].map(x=>x*magnitude).find(x=>x>=max);
  const y0=negative?86:141,h=negative?55:110,plotStart=47,spacing=73;
  for(let i=0;i<=2;i++) {
    const fraction=negative?i-1:i/2,y=y0-fraction*h;
    svg.append(graphic('line',{x1:plotStart,y1:y,x2:555,y2:y,class:'chart-grid'}),graphic('text',{x:40,y:y+4,'text-anchor':'end',class:'chart-label'},new Intl.NumberFormat('en-IN',{notation:'compact',maximumFractionDigits:1}).format(fraction*scale)));
  }
  trend.forEach((b,i)=>{
    const x=plotStart+25+i*spacing;
    for (const [j,key] of ['credit','payment'].entries()) {
      const height=h*b[key]/scale,bar=graphic('rect',{x:x+j*15-6,y:y0-Math.max(0,height),width:12,height:Math.abs(height),rx:3,class:'bar-'+key});
      bar.append(graphic('title',{},b.day+' · '+key+' '+money(b[key])));svg.append(bar);
    }
    svg.append(graphic('text',{x:x+7,y:165,'text-anchor':'middle',class:'chart-label'},dateLabel(b.day,{weekday:'short'})));
  });
  if (figures.every(n=>n===0)) svg.append(graphic('text',{x:285,y:77,'text-anchor':'middle',class:'chart-empty'},'No activity in the last seven days'));
  const details=el('details',{class:'chart-data'},el('summary',{},'View daily figures'),el('ul',{},trend.map(b=>el('li',{},dateLabel(b.day)+' · Credit '+money(b.credit)+' · Collections '+money(b.payment)))));
  return el('section',{class:'panel activity'},panelHead('Ledger activity','Credit issued and payments received',el('span',{class:'range'},icon('calendar',14),'Last 7 days')),
    el('div',{class:'legend'},el('span',{},el('i',{class:'credit-dot'}),'Credit issued'),el('span',{},el('i',{class:'payment-dot'}),'Collections')),svg,details);
}
function duePanel() {
  const list=S.data.customers.filter(c=>c.overdue>0 || c.nextDue).sort((a,b)=>(a.overdueSince || a.nextDue).localeCompare(b.overdueSince || b.nextDue)).slice(0,3);
  return el('section',{class:'panel due-panel'},panelHead('Payment reminders','Overdue and upcoming credit',icon('bell',18)),
    list.length?el('div',{class:'due-list'},list.map((c,i)=>el('div',{},avatar(c.name,i),el('div',{class:'due-who'},el('a',{href:'#customer/'+c.id,class:'person-name'},c.name),
      el('small',{class:c.overdue?'late-text':''},c.overdue?c.overdueDays+' days overdue':c.dueToday?'Due today':'Due '+dateLabel(c.nextDue,{day:'numeric',month:'short'}))),
      button(money(c.overdue || c.nextDueAmount),()=>remind(c.id),'amount-link')))):empty('All caught up','Due dates on open credit appear here.'),
    link('View reminders','reminders','panel-footer','arrow'));
}
function overview() {
  const d=S.data;
  const weekCollections=d.trend.reduce((s,b)=>s+Math.round((b.payment||0)*100),0)/100;
  const weekCredit=d.trend.reduce((s,b)=>s+Math.round((b.credit||0)*100),0)/100;
  const dueTodayCount=d.customers.filter(c=>c.dueToday>0).length;
  const overdueMsg=d.overdueCount>0?`${d.overdueCount} overdue customer${d.overdueCount===1?'':'s'} need attention`:'No overdue accounts today';
  const periodSelect=select([['day','Today'],['week','This Week'],['month','This Month'],['all','All Time']],S.dashPeriod || 'month');
  periodSelect.setAttribute('aria-label','Dashboard period');

  const morningTeaser=el('section',{class:'panel morning-teaser'},
    el('div',{class:'morning-teaser-copy'},
      el('div',{class:'morning-badge'},icon('sparkles',15),'Morning Intelligence'),
      el('strong',{},`7-day collections ${money(weekCollections)} vs credit ${money(weekCredit)} · ${overdueMsg}`),
      el('p',{class:'muted'},(dueTodayCount?`${dueTodayCount} due today · `:'')+'Open your complete daily briefing with cash sales, expenses, stock warnings, trends and voice playback.')
    ),
    el('div',{class:'actions'},link('Open Morning Intelligence','morning','primary','sparkles'),link('Ask Business Brain','insights','secondary','pulse'))
  );

  const liveGrid=el('div',{class:'stack dashboard-live','aria-live':'polite'});
  let dashRequest=0;
  async function loadDash() {
    const request=++dashRequest,period=periodSelect.value;
    S.dashPeriod=period;
    liveGrid.setAttribute('aria-busy','true');
    liveGrid.replaceChildren(el('p',{class:'loading'},'Loading business performance…'));
    try {
      const [biz,briefRes]=await Promise.all([api('business?period='+encodeURIComponent(period)),api('morning')]);
      if(!liveGrid.isConnected || request!==dashRequest)return;
      const r=biz.report,m=briefRes.morning,st=m.sections.stockWarnings,ov=m.sections.overdueCustomers;
      const topProducts=m.sections.trends.topProductsMonth || [];
      const trendSeries=m.sections.trends.series7d.map(b=>({day:b.day,value:(b.sales||0)+(b.payment||0)}));

      const perfBar=el('section',{class:'panel'},
        panelHead('Business performance',`${r.from || 'Beginning'} – ${r.to}`,el('span',{class:'range'},periodSelect.options[periodSelect.selectedIndex].textContent)),
        el('div',{class:'report-metrics'},
          el('div',{},el('small',{},'Total cash sales'),el('strong',{},money(r.sales))),
          el('div',{},el('small',{},'Total collections'),el('strong',{},money(r.collections))),
          el('div',{},el('small',{},'Expenses'),el('strong',{},money(r.expenses))),
          el('div',{},el('small',{},'Trading P&L'),el('strong',{},r.profit==null?'Cost incomplete':money(r.profit)))
        )
      );

      const salesChartPanel=el('section',{class:'panel'},
        panelHead('Sales & collections trend','Daily cash inflow over the last 7 days',el('span',{class:'range'},icon('trend',14),'Last 7 days')),
        areaTrendSvg(trendSeries,'7-day sales and collections trend')
      );

      const topSellersPanel=el('section',{class:'panel'},
        panelHead('Top selling items','By recorded cash sales this month',link('View stock','business','text-link','arrow')),
        topProducts.length
          ? el('div',{class:'top-sellers-list'},topProducts.slice(0,4).map((p,i)=>el('div',{class:'top-seller-row'},
            el('div',{class:'top-seller-who'},el('span',{class:'top-seller-rank'},String(i+1)),el('strong',{},p.name)),
            el('span',{class:'top-seller-meta'},`${p.unitsSold} ${p.unit} · ${money(p.revenue)}`)
          )))
          : empty('No cash sales yet','Add products and cash sales in Stock & expenses to rank top items.',link('Open Stock','business','secondary small'))
      );

      const alertsRow=el('div',{class:'dash-alert-row'},
        el('a',{href:'#business',class:'dash-alert-card'},
          el('div',{class:'dash-alert-left'},el('span',{class:'tile-icon sand'},icon('warning',18)),
            el('div',{},el('strong',{},'Stock Alerts'),el('small',{},!st.hasProducts?'No products tracked yet':st.lowStockCount?`${st.lowStockCount} item${st.lowStockCount===1?'':'s'} low (${st.outOfStockCount} out of stock)`:`All ${st.productsCount} products stocked`))),
          icon('chevron',17)
        ),
        el('a',{href:'#reminders',class:'dash-alert-card'},
          el('div',{class:'dash-alert-left'},el('span',{class:'tile-icon rose'},icon('users',18)),
            el('div',{},el('strong',{},'Overdue Payments'),el('small',{},ov.overdueCount?`${ov.overdueCount} customer${ov.overdueCount===1?'':'s'} · ${money(ov.overdueTotal)} overdue`:'All dated accounts current'))),
          icon('chevron',17)
        )
      );

      liveGrid.replaceChildren(perfBar,el('div',{class:'overview-grid'},salesChartPanel,topSellersPanel),alertsRow);
    } catch(e) {
      if(request===dashRequest && liveGrid.isConnected)liveGrid.replaceChildren(empty('Performance unavailable',e.message,button('Retry',loadDash,'secondary')));
    } finally {
      if(request===dashRequest)liveGrid.setAttribute('aria-busy','false');
    }
  }
  periodSelect.onchange=loadDash;
  loadDash();

  return el('div',{},title('Business overview','Your sales, collections, credit and priority alerts at a glance.',periodSelect,button('New entry',()=>entryForm(),'primary','plus')),
    metrics(),liveGrid,el('div',{class:'section-space'},morningTeaser),el('div',{class:'overview-grid section-space'},activity(),duePanel()),
    el('section',{class:'panel flush section-space'},el('div',{class:'inset'},panelHead('Recent transactions','Latest posted entries',link('View ledger','transactions','text-link','arrow'))),
    entriesTable(S.data.recent.slice(0,5),{compact:true})));
}
function sidebar(current) {
  const count=S.data?.customers.filter(c=>c.overdue>0 || c.dueToday>0).length || 0;
  const makeLink=([id,label,symbol])=>{
    const active=current===id || (current==='customer' && id==='customers');
    return el('a',{href:'#'+id,class:'nav-link'+(active?' active':''),'aria-current':active?'page':null,onclick:()=>{if(mobile.matches){menu(false);$('#main').focus();}}},icon(symbol,18),el('span',{},tr(label)),id==='reminders' && count>0 && el('small',{},count));
  };
  const primary=primaryPages.map(makeLink),tools=toolPages.map(makeLink);
  const items=S.offline?[...primary,...tools].filter(a=>['#device','#counter'].includes(a.hash)):[
    el('div',{class:'nav-caption'},'Workspace'),...primary,
    el('div',{class:'nav-caption'},'Tools'),...tools
  ];
  $('#navigation').replaceChildren(...items);
  const shop=S.config.shop || 'My shop';
  $('#shop-card').hidden=!!S.offline;$('#profile-link').hidden=!!S.offline;
  $('#shop-card').replaceChildren(el('a',{href:'#settings'},el('i',{},icon('shop',19)),el('span',{},el('strong',{},shop),el('small',{},S.config.demo?'Demo workspace':'Shop profile')),icon('chevron',15)));
  $('#profile-link').textContent=initial(S.config.shop || 'Bahi Khata');
  $('#header-date').replaceChildren(icon('calendar',15),S.data?dateLabel(S.data.today,{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'');
}
const mobile=matchMedia('(max-width: 900px)');
function watch(query,listener){if(query.addEventListener)query.addEventListener('change',listener);else query.addListener(listener);}
function menu(on) {
  document.body.classList.toggle('nav-open',on);$('#menu').setAttribute('aria-expanded',String(on));$('#scrim').hidden=!on;
  $('#sidebar').inert=mobile.matches && !on;$('.workspace').inert=mobile.matches && on;
  if(on && mobile.matches)$('#navigation a[aria-current]')?.focus();
}
watch(mobile,()=>menu(false));
$('.skip').onclick=e=>{e.preventDefault();$('#main').focus();};
$('#menu').append(icon('menu'));$('#menu').onclick=()=>menu(!document.body.classList.contains('nav-open'));$('#scrim').onclick=()=>menu(false);
window.addEventListener('keydown',e=>{
  const open=mobile.matches && document.body.classList.contains('nav-open');
  if(e.key==='Escape' && open){menu(false);$('#menu').focus();return;}
  if(e.key==='Tab' && open){
    const items=[...$('#sidebar').querySelectorAll('a[href],button:not([disabled])')].filter(n=>!n.hidden);
    const first=items[0],last=items.at(-1),active=document.activeElement;
    if(first && (!$('#sidebar').contains(active) || (e.shiftKey?active===first:active===last))){e.preventDefault();(e.shiftKey?last:first).focus();}
  }
});
function applyTheme() {
  const setting=read('bol-theme','light'),dark=setting==='dark' || (setting==='system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme=dark?'dark':'light';$('#theme').replaceChildren(icon(dark?'sun':'moon',18));
  $('#theme').setAttribute('aria-label',dark?'Use light theme':'Use dark theme');
}
$('#theme').onclick=()=>{write('bol-theme',document.documentElement.dataset.theme==='dark'?'light':'dark');applyTheme();if(location.hash==='#settings')render();};
window.addEventListener('theme-change',applyTheme);watch(matchMedia('(prefers-color-scheme: dark)'),applyTheme);applyTheme();

async function render() {
  if((!S.data && !S.offline) || locked)return;
  const version=++renderVersion,[route,id]=location.hash.slice(1).split('/'),current=S.offline && route && route!=='counter'?'device':route || 'counter';
  const config=S.offline?vault?.value?.snapshot.config:S.config;
  const scope=JSON.stringify([config?.shopId,config?.epoch]);
  if(activeCounter && current==='counter' && activeCounter.scope===scope){sidebar(current);activeCounter.refresh();return;}
  if(activeCounter){activeCounter.dispose();activeCounter=null;}
  document.body.classList.toggle('at-counter',current==='counter');
  if(activeVoice){activeVoice.dispose();activeVoice=null;}
  if(activeMorning){activeMorning.dispose();activeMorning=null;}
  if(activeInsights){activeInsights.dispose();activeInsights=null;}
  menu(false);sidebar(current);
  const label=pageTitles[current] || (current==='customer'?'Customer details':'Page');
  document.documentElement.lang=deviceLanguage();
  $('#crumb').textContent=tr(label);document.title=tr(label)+' · Bahi-Khata Bol';
  const main=$('#main');main.setAttribute('aria-busy','true');
  try {
    let content;
    switch(current) {
      case 'counter':activeCounter=createCompanion();content=activeCounter.node;break;
      case 'overview':content=overview();break;
      case 'morning':activeMorning=await morningPage();content=activeMorning.node;break;
      case 'customers':content=customersPage();break;
      case 'customer':content=await customerPage(id);break;
      case 'transactions':content=await transactionsPage();break;
      case 'reminders':content=await remindersPage();break;
      case 'reports':content=await reportsPage();break;
      case 'insights':activeInsights=insightsPage();content=activeInsights.node;break;
      case 'business':content=await businessPage();break;
      case 'settings':content=settingsPage();break;
      case 'device':content=await devicePage({entryForm:(...args)=>{if(vault?.key)update(localState());entryForm(...args);},customerForm,refresh:S.refresh,authenticated:!S.offline && !!S.data});break;
      case 'voice':
        activeVoice=createVoice({el,button,api,field,select,money,read,write,config:S.config,showReminder,update:r=>{update(r);sidebar('voice');}});
        content=el('div',{},title('Voice assistant','Speak in Hindi, Hinglish, Punjabi, Marathi or Tamil. Review each entry before saving.'),activeVoice.node);break;
      default:content=empty('Page unavailable','Return to your business overview.',link('Overview','overview'));
    }
    if(version!==renderVersion || locked)return;
    main.replaceChildren(content);main.setAttribute('aria-busy','false');
    if(current==='voice' && S.voiceMode) {const mode=S.voiceMode;S.voiceMode=null;if(mode==='mic')activeVoice.start();else activeVoice.focus();}
  }catch(e){
    if(version!==renderVersion || locked)return;
    main.replaceChildren(empty('Could not open this page',e.message,button('Retry',render,'secondary')));main.setAttribute('aria-busy','false');
  }
}
S.refresh=async()=>{
  try {
    if(window.navigator.onLine===false)throw Object.assign(Error('Offline'),{network:true});
    let fresh=await api('state');S.offline=false;
    if(vault?.value && vault.value.shopId!==fresh.config.shopId)vault.lock();
    if(vault?.key){
      if(vault.value.queue.length){await flush();if(locked)return;if(!S.offline)fresh=await api('state');}
      if(!S.offline)await vault.snapshot(fresh);
    }
    if(!locked)update(S.offline && vault?.key?localState():fresh);
  }catch(e){if(!e.network)throw e;S.offline=true;if(vault?.key)update(localState());else {S.data=null;S.config={};}}
  connection();await render();
};
window.addEventListener('hashchange',()=>{if($('#dialog').open && !locked)$('#dialog').close();render();window.scrollTo(0,0);});
function login() {
  if(locked)return;
  const pendingCount=vault?.value?.queue.length || 0;
  vault?.lock();
  locked=true;renderVersion++;if(activeVoice){activeVoice.dispose();activeVoice=null;}if(activeMorning){activeMorning.dispose();activeMorning=null;}S.data=null;S.config={};
  if(activeInsights){activeInsights.dispose();activeInsights=null;}
  activeCounter?.dispose();activeCounter=null;document.body.classList.remove('at-counter');
  $('#main').replaceChildren();$('#shop-card').replaceChildren();$('#navigation').replaceChildren();$('#notice').hidden=true;
  $('#profile-link').hidden=true;$('#header-date').replaceChildren();$('#crumb').textContent='Sign in';
  const password=el('input',{type:'password',required:true,autocomplete:'current-password'});
  connection(false);
  dialog('Sign in to your shop',form([pendingCount>0 && el('p',{role:'status'},pendingCount+' queued on this device. Sign in and unlock the outbox to sync.'),field('Shop password',password)],'Sign in',async()=>{
    await api('login',{password:password.value});locked=false;$('#dialog').close();if(pendingCount)location.hash='device';await S.refresh();
  }),false);
}
window.addEventListener('shop-locked',login);
async function init() {
  try{const session=await api('session');if(!session.authenticated){login();return;}await S.refresh();}
  catch(e){if(e.network){S.offline=true;connection();await render();}else if(!locked)$('#main').replaceChildren(empty('Could not open the ledger',e.message,button('Retry',init,'secondary')));}
}
async function sync() {
  if(!locked && !document.hidden && !$('#dialog').open && (S.offline || vault?.value?.queue.length)){await S.refresh().catch(e=>notify(e.message,true));return;}
  if(!S.data || locked || document.hidden || $('#dialog').open)return;
  try{const query=new URLSearchParams({revision:S.data.revision,day:S.data.today,epoch:S.config.epoch});
    const r=await api('state?'+query);if(!S.data)return;
    if(r.unchanged){update(r);activeCounter?.refresh();if(location.hash==='#reminders')await render();return;}
    const changed=S.data.revision!==r.state.revision || S.data.today!==r.state.today || S.config.epoch!==r.config.epoch;
    update(r);if(changed && vault?.key)await vault.snapshot(r);
    if((changed || location.hash==='#reminders') && !activeVoice)await render();}catch(e){if(e.network){S.offline=true;connection();await render();}else if(!locked)notify(e.message,true);}
}
document.addEventListener('visibilitychange',sync);window.setInterval(sync,60000);
window.addEventListener('offline',()=>{S.offline=true;connection();if(!$('#dialog').open)render();});
window.addEventListener('online',()=>{if(!locked)S.refresh().catch(e=>notify(e.message,true));});
setupDevice();
init();
