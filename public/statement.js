import {el,button,panelHead,empty,table,dateLabel,money} from './components.js';

export function statementView(r,...actions){
  const values=[['Opening balance',r.opening],['Credit issued',r.credit],['Payments received',r.payment],['Closing balance',r.closing]];
  const summary=el('div',{class:'report-metrics'},values.map(([s,n])=>el('div',{},el('small',{},s),el('strong',{},money(n)))));
  let page=0;const listing=el('div');
  function draw() {
    const slice=r.rows.slice(page*30,(page+1)*30);
    listing.replaceChildren(slice.length?table(['Date (IST)','Customer','Credit','Payment','Running balance'],slice.map(e=>el('tr',{},el('td',{},dateLabel(e.day)),el('td',{},e.name,e.reversal && el('small',{class:'reversal-label'},'Reversal')),
      el('td',{},e.type==='udhaar'?money(e.amount):'—'),el('td',{},e.type==='payment'?money(e.amount):'—'),el('td',{class:'currency'},money(e.balance))))):empty('No entries in this period','The opening and closing balances include earlier activity.'));
    if(r.rows.length>30) {const prev=button('Previous',()=>{page--;draw();},'secondary small'),next=button('Next',()=>{page++;draw();},'secondary small');prev.disabled=!page;next.disabled=(page+1)*30>=r.rows.length;
      listing.append(el('div',{class:'pagination'},prev,el('span',{},'Page '+(page+1)),next));}
  }
  draw();return el('section',{class:'panel flush'},el('div',{class:'inset'},panelHead(r.customer ? el('span',{},r.customer) : 'Business statement',
    (r.from?dateLabel(r.from):'Beginning of ledger')+' – '+dateLabel(r.to),actions.length>0 && el('div',{class:'actions'},actions)),summary),listing);
}
