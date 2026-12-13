'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('multipage PDF index, page tree and binary stream lengths address the correct objects',async()=>{
  const {pdfDocument}=await import('../public/pdf.js');
  const first=Uint8Array.from([255,216,0,255,13,10,255,217]),second=Uint8Array.from([255,216,1,0,255,217]);
  const blob=pdfDocument([first,second],20,40);
  const bytes=Buffer.from(await blob.arrayBuffer()),raw=bytes.toString('latin1');
  const xref=Number(raw.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.equal(raw.slice(xref,xref+4),'xref');assert.match(raw,/\/Count 2 \/Kids \[3 0 R 6 0 R\]/);
  const rows=raw.slice(xref).split('\n').slice(3,11);
  for(const [i,row] of rows.entries())assert.ok(raw.slice(Number(row.slice(0,10))).startsWith((i+1)+' 0 obj'));
  for(const [i,page] of [first,second].entries()){
    const object=4+i*3,start=raw.indexOf('stream\n',raw.indexOf(object+' 0 obj'))+7;
    assert.deepEqual(bytes.subarray(start,start+page.length),Buffer.from(page));assert.equal(raw.slice(start+page.length,start+page.length+10),'\nendstream');
  }
});
