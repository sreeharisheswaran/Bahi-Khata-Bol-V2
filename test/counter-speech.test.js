'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCounterSpeech}=require('../public/counter-speech.js');

function rig(t,options={}){
  const host=new EventTarget(),doc=new EventTarget();
  doc.hidden=false;host.document=doc;host.isSecureContext=true;host.navigator={};
  const sessions=[],turns=[],messages=[],transcripts=[],states=[],spoken=[];
  let cancellations=0,suspensions=0;
  host.SpeechRecognition=class {
    constructor(){sessions.push(this);}
    start(){this.onstart?.();}
    abort(){this.aborted=true;}
    stop(){this.stopped=true;return this.onend?.();}
  };
  host.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
  host.speechSynthesis={getVoices:()=>[{voiceURI:'regional',lang:'ta-IN'},{voiceURI:'other',lang:'hi-IN'}],
    cancel:()=>{cancellations++;},speak:u=>spoken.push(u)};
  options.configure?.(host);
  const speech=createCounterSpeech({host,locale:()=>'hi-IN',onState:(state,foreground)=>states.push([state,foreground]),
    onTranscript:text=>transcripts.push(text),onMessage:text=>messages.push(text),onTurn:(text,meta)=>turns.push({text,...meta}),
    onSamples:options.onSamples,onSuspend:()=>{suspensions++;}});
  const result=(transcript,isFinal,confidence=.95)=>Object.assign([{transcript,confidence}],{isFinal});
  t.after(()=>speech.dispose());
  return {host,doc,sessions,turns,messages,transcripts,states,spoken,speech,result,
    get cancellations(){return cancellations;},get suspensions(){return suspensions;}};
}
test('simulated recognition shows interim words, submits once, ignores repeated finals and incomplete corrections',async t=>{
  const {speech,sessions,turns,transcripts,result}=rig(t);speech.start();
  const first=sessions[0],text='Ramesh ke naam 300 likh';
  first.onresult({results:[result('Ramesh ke',false)]});assert.deepEqual(turns,[]);assert.equal(transcripts.at(-1),'Ramesh ke');
  first.onresult({results:[result(text,true)]});first.onresult({results:[result(text,true)]});await first.onend();
  assert.deepEqual(turns,[{text,source:'speech',confidence:.95,foreground:false}]);
  speech.start();sessions[1].onresult({results:[result(text,true)]});await sessions[1].onend();
  assert.equal(turns.length,1);
  speech.start();sessions[2].onresult({results:[result('Rani paid 200',true),result('sorry I meant',false)]});
  await sessions[2].onend();assert.equal(turns.length,1);assert.equal(speech.state,'idle');
});
test('foreground speech waits through ordinary silence and stops after two retries of a service failure',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {speech,sessions,messages}=rig(t);speech.start(true);
  assert.equal(speech.foreground,true);assert.equal(speech.state,'listening');
  for(let i=0;i<4;i++){sessions.at(-1).onerror({error:'no-speech'});t.mock.timers.tick(800);}
  assert.equal(messages.length,0);assert.equal(sessions.length,5);
  sessions.at(-1).onerror({error:'network'});t.mock.timers.tick(450);
  sessions.at(-1).onerror({error:'network'});t.mock.timers.tick(900);
  sessions.at(-1).onerror({error:'network'});t.mock.timers.tick(5000);
  assert.equal(sessions.length,7);assert.equal(speech.foreground,false);assert.match(messages.at(-1),/type/i);
});
test('permission denial, service failure after a final, insecure contexts and privacy keep capture closed',async t=>{
  const permission=new EventTarget();permission.state='denied';
  const {speech,host,sessions,messages,turns,result}=rig(t,{configure(h){h.navigator.permissions={query:async()=>permission};}});
  await new Promise(resolve=>setImmediate(resolve));speech.start(true);
  assert.equal(sessions.length,0);assert.match(messages.at(-1),/microphone/i);
  permission.state='granted';permission.dispatchEvent(new Event('change'));speech.start();
  const r=sessions[0],late=r.onend;r.onresult({results:[result('Rani paid 100',true)]});r.onerror({error:'not-allowed'});await late();
  assert.deepEqual(turns,[]);speech.privacy(true);speech.start();assert.equal(sessions.length,1);
  speech.privacy(false);host.isSecureContext=false;speech.start();assert.equal(sessions.length,1);assert.match(messages.at(-1),/HTTPS/);
});
test('two plausible final amounts trigger clarification even when the highest speech score is strong',async t=>{
  const {speech,sessions,turns,result}=rig(t);speech.start();
  const alternatives=result('Rani paid 200',true,.96);alternatives.push({transcript:'Rani paid 300',confidence:.94});
  const r=sessions[0];r.onresult({results:[alternatives]});await r.onend();assert.equal(turns[0].competing,true);
  const {Conversation}=require('../public/conversation.js'),chat=new Conversation();
  const book={config:{shopId:'a',epoch:'e'},state:{customers:[{id:'r',name:'Rani',balance:500}],recent:[]}};
  assert.equal(chat.turn(turns[0].text,turns[0],book).kind,'unclearSpeech');
  assert.equal(chat.turn('yes',{source:'text'},book).kind,'expired');
});

test('unsupported recognition and service/language failures keep text fallback and discard final audio',async t=>{
  const unsupported=rig(t,{configure(host){delete host.SpeechRecognition;}});unsupported.speech.start(true);
  assert.equal(unsupported.speech.foreground,false);assert.match(unsupported.messages.at(-1),/type below/i);assert.deepEqual(unsupported.turns,[]);
  for(const code of ['language-not-supported','network','service-not-allowed']){
    const ui=rig(t);ui.speech.start();const r=ui.sessions[0],late=r.onend;
    r.onresult({results:[ui.result('Rani paid 200',true)]});r.onerror({error:code});await late();
    assert.deepEqual(ui.turns,[],code);assert.equal(ui.speech.state,'idle');assert.match(ui.messages.at(-1),/typ/i);
  }
  const syncError=rig(t,{configure(host){host.SpeechRecognition=class{start(){throw Object.assign(Error(),{name:'NotSupportedError'});}abort(){}};}});
  syncError.speech.start();assert.match(syncError.messages.at(-1),/selected language/);assert.deepEqual(syncError.turns,[]);
});

test('low or missing speech confidence cannot fast-post or verbally approve a financial entry',async t=>{
  const {Conversation}=require('../public/conversation.js');
  for(const confidence of [undefined,0,.4,.84]){
    const chat=new Conversation(),book={config:{shopId:'a',epoch:'e'},state:{customers:[{id:'r',name:'Rani',balance:500}],recent:[]}};
    const ui=rig(t);ui.speech.start();const r=ui.sessions[0];r.onresult({results:[ui.result('Rani paid 200',true,confidence)]});await r.onend();
    const result=chat.turn(ui.turns[0].text,{...ui.turns[0],confidence},book);
    assert.equal(result.need,'review');assert.equal(chat.turn('yes',{source:'speech',confidence},book).kind,'tapConfirm');
    assert.equal(chat.approve(book).kind,'post','only explicit review approval creates an operation');
  }
});

test('unavailable voice enumeration and failed synthesis retain locale and return to a usable state',t=>{
  const ui=rig(t,{configure(host){delete host.speechSynthesis.getVoices;}});
  ui.speech.say('Your balance is 250 rupees.','en');assert.equal(ui.spoken[0].lang,'en-IN');assert.equal(ui.spoken[0].voice,null);
  ui.spoken[0].onerror({error:'synthesis-failed'});assert.equal(ui.speech.state,'idle');assert.match(ui.messages.at(-1),/still visible/);
  const throwing=rig(t,{configure(host){host.speechSynthesis.getVoices=()=>{throw Error('Unavailable');};host.speechSynthesis.speak=()=>{throw Error('Unavailable');};}});
  throwing.speech.say('Recorded.','hi');assert.equal(throwing.speech.state,'idle');assert.match(throwing.messages.at(-1),/still visible/);
  const noSpeech=rig(t,{configure(host){delete host.speechSynthesis;}});noSpeech.speech.say('Read on screen.','ta');assert.equal(noSpeech.speech.state,'idle');
});
test('a shopkeeper can interrupt a regional spoken reply; hiding and freezing release the mic and discard late audio',async t=>{
  let tracksStopped=0,contextsClosed=0,sampleCount=0;
  const ui=rig(t,{configure(host){
    host.navigator.mediaDevices={getUserMedia:async()=>({getTracks:()=>[{stop:()=>{tracksStopped++;}}]})};
    host.AudioContext=class {
      createAnalyser(){return {getByteTimeDomainData(){}};}
      createMediaStreamSource(){return {connect(){}};}
      async close(){contextsClosed++;}
    };
    host.requestAnimationFrame=()=>1;host.cancelAnimationFrame=()=>{};
  },onSamples:s=>{if(s)sampleCount++;}});
  const {speech,doc,sessions,spoken,turns,result}=ui;
  speech.say('கணக்கில் வரவு','ta','regional');assert.equal(speech.state,'speaking');assert.equal(spoken[0].voice.voiceURI,'regional');
  const before=ui.cancellations;speech.start(true);assert.ok(ui.cancellations>before);assert.equal(spoken[0].onend,null);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(sampleCount,1);
  const r=sessions[0],late=r.onend;r.onresult({results:[result('Bahi, Rani paid 10',true)]});
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));await late();
  assert.equal(r.aborted,true);assert.equal(tracksStopped,1);assert.equal(contextsClosed,1);assert.deepEqual(turns,[]);
  assert.equal(speech.foreground,false);speech.start();assert.equal(sessions.length,1);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(sessions.length,1);
  speech.start();doc.dispatchEvent(new Event('freeze'));assert.equal(ui.suspensions,2);assert.equal(speech.state,'idle');
});

test('mobile speech avoids exclusive mic conflict, ignores zero-confidence secondary alternatives and accepts interim on end',async t=>{
  let mediaCalls=0;
  const {speech,sessions,turns,result}=rig(t,{configure(host){
    host.navigator.userAgent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36';
    host.navigator.mediaDevices={getUserMedia:async()=>{mediaCalls++;return {getTracks:()=>[]};}};
  }});
  speech.start();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(mediaCalls,0,'mobile phones must not steal SpeechRecognition microphone via getUserMedia');

  // Android Chrome often gives confidence 0 on secondary alternatives.
  const androidAlt=result('aaj kitna paisa aaya',true,0.92);
  androidAlt.push({transcript:'aaj kitna paise aaya',confidence:0});
  sessions[0].onresult({results:[androidAlt]});
  await sessions[0].onend();
  assert.equal(turns.length,1);
  assert.equal(turns[0].competing,undefined);

  // Mobile Safari / Android may end after emitting only an interim result.
  speech.start();
  sessions[1].onresult({results:[result('Rani paid 200',false,0)]});
  await sessions[1].onend();
  assert.equal(turns.length,2);
  assert.equal(turns[1].text,'Rani paid 200');
  assert.equal(turns[1].confidence,0,'interim fallback stays unverified so money actions still require review');
});
