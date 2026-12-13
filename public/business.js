import {S,el,button,field,select,form,dialog,title,panelHead,money,table,api,dateLabel,notify,empty,tag,$} from './components.js';
const labels={product:'Add product',edit:'Edit product',in:'Stock in',out:'Stock out',purchase:'Paid purchase',sale:'Cash sale',expense:'Paid expense'};
const input=(props={})=>el('input',props);
function journalDetails(e,products) {
  const p=products.find(p=>p.id===e.data.productId),a=e.impact;
  return el('div',{class:'stack'},el('strong',{},p?.name || e.data.name || e.data.note),
    el('p',{},labels[e.data.kind]+(e.data.quantity?' · '+e.data.quantity+' '+p.unit:'')),e.data.note && el('p',{},e.data.note),
    p && el('p',{},'Stock '+a.before+' → '+a.after+' '+p.unit),
    el('p',{},'Cash in '+money(a.cashIn)+' · Cash out '+money(a.cashOut)),
    ['sale','out'].includes(e.data.kind) && el('p',{},'FIFO cost '+(a.cost==null?'unknown':money(a.cost))),
    a.lots.length>0 && table(['Source lot','Quantity','Unit cost'],a.lots.map(l=>el('tr',{},el('td',{},l.id),el('td',{},l.quantity),el('td',{},l.unitCost==null?'Unknown':money(l.unitCost))))));
}
async function review(data,products,id) {
  const preview=await api('business/preview',{data});
  const ref=id || crypto.randomUUID();
  dialog('Review shop operation',form([journalDetails(preview,products),
    button('Refresh preview',()=>review(data,products,ref),'quiet')],'Confirm '+labels[data.kind].toLowerCase(),async()=>{
    await api('business',{data:preview.data,version:preview.version,shopId:preview.shopId,epoch:preview.epoch,requestId:ref,confirm:true});$('#dialog').close();notify('Shop operation recorded.');await S.refresh();
  }));
}
function productForm(products,p){
  const name=input({required:true,value:p?.name || '',maxLength:120}),sku=input({required:true,maxLength:50,value:p?.sku || ''}),
    unit=input({required:true,value:p?.unit || 'piece',readOnly:!!p}),threshold=input({type:'number',min:0,step:1,required:true,value:p?.threshold ?? 0});
  const productId=p?.id || crypto.randomUUID();
  dialog(p?'Edit product':'Add product',form([field('Product name',name),field('SKU',sku),field('Stock unit',unit),field('Low-stock threshold',threshold)],'Review product',()=>
    review({kind:p?'edit':'product',productId,name:name.value,sku:sku.value,unit:unit.value,threshold:Number(threshold.value)},products)));
}
function movement(products,p){
  const kind=select([['purchase','Paid purchase'],['sale','Cash sale'],['in','Opening stock / stock in'],['out','Write off / stock out']],'purchase');
  const qty=input({type:'number',required:true,min:1,step:1,inputMode:'numeric'}),price=input({type:'number',min:0,step:'.01',inputMode:'decimal'}),note=input({maxLength:200});
  const priceField=field('Actual unit cost (₹)',price);
  function adjust(){priceField.hidden=kind.value==='out';price.required=['purchase','sale'].includes(kind.value);
    priceField.querySelector('span').textContent=kind.value==='sale'?'Cash selling price per unit (₹)':kind.value==='in'?'Actual unit cost (₹), leave blank if unknown':'Actual purchase price per unit (₹)';}
  kind.onchange=adjust;adjust();
  dialog('Record stock movement',form([el('strong',{},p.name+' · '+p.onHand+' '+p.unit+' on hand'),field('Operation',kind),field('Quantity ('+p.unit+')',qty),
    priceField,field('Note',note)],'Review movement',()=>review({kind:kind.value,productId:p.id,quantity:Number(qty.value),unitPrice:price.value,unitCost:price.value || null,note:note.value},products)));
}
function expense(products) {
  const note=input({required:true,maxLength:200}),amount=input({type:'number',min:'.01',step:'.01',required:true,inputMode:'decimal'});
  dialog('Record expense',form([field('What was paid for?',note),field('Amount paid (₹)',amount)],'Review expense',()=>review({kind:'expense',note:note.value,amount:amount.value},products)));
}
export async function businessPage(){
  const period=select([['day','Daily'],['week','Weekly'],['month','Monthly'],['all','All time']],S.businessPeriod || 'month');
  period.onchange=()=>{S.businessPeriod=period.value;S.eventPage=S.paymentPage=1;S.refresh().catch(e=>notify(e.message,true));};
  const {products,report:r}=await api('business?'+new URLSearchParams({period:period.value,page:S.eventPage || 1,collectionPage:S.paymentPage || 1}));
  function pager(key) {
    const {current,max}=r[key];if(max<=1)return null;
    const go=n=>{S[key]=n;return S.refresh();};
    const prev=button('Previous',()=>go(current-1)),next=button('Next',()=>go(current+1));
    prev.disabled=current===1;next.disabled=current===max;
    return el('div',{class:'pagination'},prev,el('span',{},current+' / '+max),next);
  }
  const cards=[['Customer collections',money(r.collections)],['Cash sales',money(r.sales)],['Net cash flow',money(r.cashFlow)],['Recorded trading P&L',r.profit==null?'Cost incomplete':money(r.profit)]];
  const search=input({type:'search',placeholder:'Search products or SKU','aria-label':'Search products or SKU',value:S.stockSearch || ''});
  const filter=select([['all','All stock'],['low','Low stock'],['out','Out of stock']],S.stockFilter || 'all');
  filter.setAttribute('aria-label','Stock filter');
  const stockBody=el('div',{'aria-live':'polite'});
  function drawStock(){
    S.stockSearch=search.value;S.stockFilter=filter.value;
    const query=search.value.trim().toLocaleLowerCase();
    const visible=products.filter(p=>(p.name.toLocaleLowerCase().includes(query) || p.sku.toLocaleLowerCase().includes(query)) &&
      (filter.value==='all' || (filter.value==='out'?p.onHand===0:p.low)));
    stockBody.replaceChildren(visible.length?table(['Product','SKU','On hand','Stock alert','Actions'],visible.map(p=>el('tr',{},
      el('td',{},p.name),el('td',{},p.sku),el('td',{class:'currency'},p.onHand+' '+p.unit),
      el('td',{},p.onHand===0?tag('Out of stock','late'):p.low?tag('Low · reorder at '+p.threshold,'amber'):tag('In stock','green')),
      el('td',{},el('div',{class:'actions'},button('Movement',()=>movement(products,p),'secondary small'),button('Edit',()=>productForm(products,p),'quiet')))))):
      empty(products.length?'No matching products':'Start tracking your stock',products.length?'Try another name, SKU or stock filter.':'Add your first product, then record a purchase or opening stock.'));
  }
  search.oninput=drawStock;filter.onchange=drawStock;drawStock();
  const history=r.events.length?table(['Date','Operation','Product / expense','Details'],r.events.map(e=>el('tr',{},el('td',{},dateLabel(e.ts)),el('td',{},labels[e.data.kind]),
    el('td',{},products.find(p=>p.id===e.data.productId)?.name || e.data.note),el('td',{},button('View',()=>dialog('Shop record',journalDetails(e,products)),'secondary small'))))):el('p',{},'No shop operations in this period.');
  return el('div',{class:'stack'},title('Stock & expenses','Manage merchandise and cash spending separately from customer credit.',button('Paid expense',()=>expense(products),'secondary'),button('Add product',()=>productForm(products),'primary','plus')),
    el('section',{class:'panel stack'},panelHead('Stock on hand',products.filter(p=>p.low).length+' products at or below the reorder threshold'),
      el('div',{class:'stock-tools'},search,filter),stockBody),
    el('section',{class:'panel stack'},panelHead('Cash flow and trading result',(r.from || 'Beginning of ledger')+' – '+r.to+' IST',field('Accounting period',period)),
      el('div',{class:'report-metrics'},cards.map(([label,value])=>el('div',{},el('small',{},label),el('strong',{},value)))),
      el('details',{class:'calculation-details'},el('summary',{},'How these figures are calculated'),
      el('p',{},'Cash flow = '+money(r.collections)+' ledger collections + '+money(r.sales)+' cash sales − '+money(r.purchases)+' paid purchases − '+money(r.expenses)+' paid expenses.'),
      el('p',{},r.profit==null?'Profit is unavailable. '+r.missingCost.length+' outgoing movements contain units without a recorded cost.':
        'Trading result = '+money(r.sales)+' cash sales − '+money(r.saleCost)+' FIFO cost of sold units − '+money(r.writeOff)+' stock written off − '+money(r.expenses)+' expenses.'),
      el('p',{class:'muted'},'This result covers recorded merchandise cash sales, stock losses and expenses. Customer credit has no linked product cost. Collections settle receivables.')),
      r.collectionRows.length>0 && el('details',{open:r.paymentPage.current>1},el('summary',{},'Collection records ('+r.collectionCount+')'),table(['Date','Customer','Signed payment'],r.collectionRows.map(e=>el('tr',{},el('td',{},e.day),el('td',{},e.name),el('td',{},money(e.amount))))),pager('paymentPage'))),
    el('section',{class:'panel stack'},panelHead('Shop journal','Recorded stock and cash operations for the selected period.'),history,pager('eventPage')));
}
