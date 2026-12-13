import {statementView} from './statement.js';
import { S,el,button,select,field,title,panelHead,api,dialog,form,saved,update } from './components.js';
import { download,notify,read,write } from './components.js';
import { languages } from './voice.js';
import { statementPdf } from './pdf.js';
import { languageOptions,deviceLanguage } from './language.js';
import { openInstallFlow,installStatus } from './device.js';

export async function reportsPage() {
  const opt=S.reportFilter;
  const period=select([['day','Daily'],['week','Weekly'],['month','Monthly'],['all','All time']],opt.period || 'month');
  const day=el('input',{type:'date',value:opt.date || S.data.today});
  const customer=select([['','All customers'],...S.data.customers.map(c=>[c.id,c.name])],opt.customerId || '');
  const body=el('div',{class:'report-result','aria-live':'polite'});let sequence=0;
  async function load() {
    const seq=++sequence;body.replaceChildren(el('p',{class:'loading'},'Loading report…'));
    if(!day.value)day.value=S.data.today;
    S.reportFilter={period:period.value,date:day.value,customerId:customer.value};
    const params=new URLSearchParams(S.reportFilter);
    try {
      const {report:r}=await api('report?'+params);
      if(seq!==sequence)return;
      const pdf=button('Download PDF',async()=>{pdf.disabled=true;try{download(await statementPdf(r,S.config.shop),'statement-'+r.to+'.pdf');}finally{pdf.disabled=false;}},'primary','download');
      const csv=el('a',{href:'/api/report.csv?'+params,download:'ledger-'+r.to+'.csv',class:'secondary'},'Download CSV');
      body.replaceChildren(statementView(r,csv,pdf));
    } catch(error){if(seq===sequence)body.replaceChildren(el('div',{class:'panel stack'},el('p',{class:'form-error',role:'alert'},error.message),button('Retry report',load,'secondary')));}
  }
  period.onchange=load;day.onchange=load;customer.onchange=load;
  await load();
  return el('div',{},title('Reports','Review your books by period or download a customer statement.'),
    el('section',{class:'panel report-filters'},field('Report period',period),field('Through date (IST)',day),field('Customer',customer)),body);
}

function restoreForm(file) {
  if (!file) return;
  return (async()=>{
    if(file.size>63*1024*1024)throw Error('Choose a backup smaller than 63 MiB for browser restore.');
    let data;try {data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{throw Error('The selected file is not valid JSON.');}
    if(data?.format!=='bahi-khata-bol' || ![1,3].includes(data.version) || !Array.isArray(data.customers) || !Array.isArray(data.entries))throw Error('Choose a supported Bahi-Khata Bol backup.');
    const confirm=el('input',{required:true,pattern:'RESTORE',autocomplete:'off'}),revision=S.data.revision;
    dialog('Restore ledger',form([el('p',{},'Replace this ledger with '+data.customers.length+' customers and '+data.entries.length+' transactions, and replace stock and expenses with '+(data.business?.length || 0)+' business records. The server saves a recovery copy first. Automatic sending will be paused.'),
      field('Type RESTORE to continue',confirm)],'Restore backup',async()=>{
      const r=await api('restore',{backup:data,revision,confirm:confirm.value});await saved(r,'Ledger restored. Recovery copy: '+r.recoveryFile);
    }));
  })().catch(e=>notify(e.message,true));
}

export function settingsPage() {
  const expectedRevision=S.data.revision;
  const c=S.config,shop=el('input',{maxLength:100,value:c.shop || '',placeholder:'Your shop name'}),
    lang=select(Object.entries(languages),c.lang),automatic=el('input',{type:'checkbox',checked:c.autoRemind});
  automatic.disabled=c.whatsapp!=='enabled' || !c.template;
  const upload=el('input',{type:'file',accept:'.json,application/json'});upload.onchange=()=>{restoreForm(upload.files[0]);upload.value='';};
  const profile=form([field('Shop name',shop),field('Default customer and voice language',lang),
    el('label',{class:'checkbox'},automatic,'Send automatic WhatsApp reminders'),
    el('p',{class:'muted'},automatic.disabled?'Automatic sending requires WhatsApp credentials and an approved template on the server.':
      'Due accounts with customer consent receive at most one API reminder per day, between 9 am and 8 pm IST.')],'Save settings',async()=>{
      const r=await api('settings',{shop:shop.value,lang:lang.value,autoRemind:automatic.checked,expectedRevision});update(r);notify('Shop profile saved.');await S.refresh();
    });
  const theme=select([['light','Light'],['dark','Dark'],['system','Use device setting']],read('bol-theme','light'));
  const language=select(languageOptions,deviceLanguage());
  language.onchange=()=>{write('bol-language',language.value);S.refresh().catch(e=>notify(e.message,true));};
  theme.onchange=()=>{write('bol-theme',theme.value);window.dispatchEvent(new Event('theme-change'));};
  const backup=el('a',{href:'/api/backup',download:'bahi-khata-backup-'+S.data.today+'.json',class:'secondary'},'Download backup');
  const panels=[el('section',{class:'panel'},panelHead('Shop profile','Used for customer reminders and statements.'),profile),
    el('div',{class:'stack'},el('section',{class:'panel'},panelHead('Appearance'),el('div',{class:'stack'},field('Theme on this device',theme),field('Ledger labels on this device',language))),
      el('section',{class:'panel'},panelHead('Backup & restore','The backup contains customer contacts, entries and audit history. Store it privately.'),
        el('div',{class:'stack'},c.backup && el('p',{class:c.backup.status==='failed'?'form-error':'muted'},
          c.backup.intervalHours?'Scheduled every '+c.backup.intervalHours+' hours · '+c.backup.status+
          (c.backup.lastVerified?' · Last verified '+new Date(c.backup.lastVerified).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':''):'Scheduled backups are off.'),
        backup,field('Restore a JSON backup',upload))),
      el('section',{class:'panel'},panelHead('Phone app','Install Bahi-Khata Bol on Android or iPhone home screen.'),
        el('div',{class:'stack'},
          el('p',{class:'muted'},installStatus()==='installed'
            ? 'Installed and running in standalone app mode.'
            : installStatus()==='prompt'
              ? 'Ready for one-tap install onto your home screen.'
              : 'Install via Chrome (⋮ → Install app) or Safari (Share → Add to Home Screen) over HTTPS or localhost.'),
          installStatus()!=='installed' && button('Install on phone',openInstallFlow,'secondary','download')
        )),
      el('section',{class:'panel'},panelHead('Connections'),el('dl',{class:'facts'},el('dt',{},'Voice parser'),el('dd',{},'Local rules on the shop server'),el('dt',{},'Optional AI fallback'),el('dd',{},c.llm),el('dt',{},'WhatsApp API'),el('dd',{},c.whatsapp),el('dt',{},'Access'),el('dd',{},c.protected?'Password protected':'Local workspace')),
        c.protected && button('Sign out',async()=>{await api('logout',{});location.reload();},'secondary','lock')))];
  const demoAction=(path,verb)=>dialog(verb+' demo shop',form(el('p',{},'This replaces records in the separate demo ledger.'),verb+' demo shop',async()=>saved(await api('demo/'+path,{}),'Demo ledger updated.')));
  return el('div',{},title('Settings','Manage your shop, appearance and ledger backups.'),el('div',{class:'settings-grid'},panels),
    c.demo && el('section',{class:'panel section-space'},panelHead('Demo shop'),el('div',{class:'actions'},button('Load demo shop',()=>demoAction('seed','Load'),'secondary'),button('Clear demo shop',()=>demoAction('reset','Clear'),'secondary'))));
}
