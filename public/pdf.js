// Let the browser shape Indic text before encoding each A4 page into the PDF.
const encoder = new TextEncoder();
export function pdfDocument(pages,width,height) {
  const parts=[], offsets=[0]; let length=0;
  function push(data) { const bytes=typeof data==='string'?encoder.encode(data):data; parts.push(bytes); length+=bytes.length; }
  function object(id,...content) { offsets[id]=length; push(id+' 0 obj\n'); for (const item of content) push(item); push('\nendobj\n'); }
  push('%PDF-1.4\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  pages.forEach((bytes,i) => {
    const id=3+i*3, drawing='q 595 0 0 842 0 0 cm /PageImage Do Q';
    object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
    object(id+1,`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,bytes,'\nendstream');
    object(id+2,'<< /Length '+encoder.encode(drawing).length+' >>\nstream\n'+drawing+'\nendstream');
  });
  const start=length;
  push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) push(String(offset).padStart(10,'0')+' 00000 n \n');
  push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}

export async function statementPdf(report,shop) {
  const canvas=document.createElement('canvas');
  const width=1240,height=1754; canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d'); if (!ctx) throw Error('PDF export requires browser canvas support.');
  await document.fonts.ready;
  const currency=n=>new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
  const pages=[]; let y=0;
  function text(value,x,top,size=22,color='#183a32',weight=400,right=false,maxWidth) {
    ctx.fillStyle=color;ctx.font=weight+' '+size+'px "Nirmala UI", system-ui, sans-serif';ctx.textAlign=right?'right':'left';
    if (maxWidth==null) ctx.fillText(String(value),x,top);
    else ctx.fillText(String(value),x,top,maxWidth);
  }
  function header() {
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
    text(shop || 'Bahi-Khata Bol',64,100,40,'#145140',700,false,1100);
    text(report.customer?'Customer statement · '+report.customer:'Business report',64,160,30,'#183a32',600,false,1100);
    text((report.from || 'Beginning of ledger')+' — '+report.to+'  ·  IST  ·  INR',64,208);
    text('Opening balance  '+currency(report.opening),64,254);
    ctx.fillStyle='#edf4ee';ctx.fillRect(56,294,1128,64);
    for (const [s,x,right] of [['Date',68],['Customer',218],['Due date',524],['Credit',820,true],['Payment',985,true],['Balance',1172,true]]) text(s,x,335,20,'#315146',700,right);
    y=397;
  }
  async function finish() {
    text('Bahi-Khata Bol',64,height-52,18,'#506961');
    text('Page '+(pages.length+1),width-64,height-52,18,'#506961',400,true);
    const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.91));
    if (!image) throw Error('The browser could not generate the PDF.');
    pages.push(new Uint8Array(await image.arrayBuffer()));
  }
  function nameLines(name) {
    ctx.font='400 21px "Nirmala UI", system-ui, sans-serif';
    const chars=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(name),s=>s.segment):Array.from(name);
    const lines=[]; let line='';
    for (const c of chars) { if (line && ctx.measureText(line+c).width>285) {lines.push(line);line='';} line+=c; }
    lines.push(line); return lines;
  }
  header();
  for (const r of report.rows) {
    const name=nameLines(r.name);
    if(r.reversal)name.push('Reversal');
    const step=Math.max(59,name.length*30+20);
    if (y+step>height-150) { await finish();header(); }
    text(r.day,68,y,19); name.forEach((s,i)=>text(s,218,y+30*i,21));
    text(r.due || '—',524,y,19); text(r.type==='udhaar'?currency(r.amount):'—',820,y,20,'#183a32',400,true,147);
    text(r.type==='payment'?currency(r.amount):'—',985,y,20,'#183a32',400,true,152);
    text(currency(r.balance),1172,y,20,'#183a32',400,true,176);
    y+=step; ctx.fillStyle='#e0e7e2';ctx.fillRect(64,y-35,1112,1);
  }
  if (y+125>height-100) { await finish();header(); }
  text('Total credit  '+currency(report.credit)+'     Total collections  '+currency(report.payment),64,y+25,23);
  text('Closing balance   ₹'+currency(report.closing),64,y+83,31,'#145140',700);
  await finish();
  return pdfDocument(pages,width,height);
}
