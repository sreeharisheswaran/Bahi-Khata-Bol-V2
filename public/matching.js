import {skeleton} from './parser.js';

export const canonical = s => s.normalize('NFC').trim().toLocaleLowerCase().replace(/\s+/g,' ');
function near(a,b) {
  if(a.length<4 || b.length<4 || Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length && j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length>=b.length)i++;
    if(b.length>=a.length)j++;
  }
  return edits+(a.length-i)+(b.length-j)<=1;
}
export function matches(all,name,spoken=false) {
  const literal=canonical(name),exact=all.filter(c=>canonical(c.name)===literal);
  const sameFirst=c=>canonical(c.name).split(' ')[0]===literal;
  if(exact.length && !spoken)return {exact:true,rows:literal.includes(' ')?exact:all.filter(sameFirst)};
  const key=skeleton(name),first=skeleton(name.trim().split(/\s/)[0]);
  const rows=all.filter(c=>{
    const s=skeleton(c.name);
    return exact.includes(c) || (spoken && sameFirst(c)) || (key && (key===s || near(key,s) ||
      (first && (!exact.length || !literal.includes(' ')) && first===skeleton(c.name.split(/\s/)[0]))));
  });
  return {exact:!!exact.length,rows};
}
