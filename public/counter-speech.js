// One foreground recognition cycle produces at most one submitted turn.
export function createCounterSpeech({host=window,locale,onState,onTranscript,onTurn,onMessage,onSamples,onSuspend,onAlternatives}) {
  const doc=host.document,synth=host.speechSynthesis,Recognition=host.SpeechRecognition || host.webkitSpeechRecognition;
  let session=null,utterance=null,foreground=false,busy=false,disposed=false,privateMode=false;
  let epoch=0,retries=0,restart,watchdog,speechTimer,meter=null,permission,lastFinal='',lastTime=0;
  let state='idle';
  const stateTo=value=>{state=value;onState(value,foreground);};
  const canListen=()=>!disposed && !privateMode && !doc.hidden;
  function releaseMeter(){
    if(!meter)return;
    host.cancelAnimationFrame?.(meter.frame);meter.stream.getTracks().forEach(track=>track.stop());meter.context.close().catch(()=>{});meter=null;
    onSamples?.(null);
  }
  async function startMeter(current){
    const Context=host.AudioContext || host.webkitAudioContext;
    if(!Context || !host.navigator.mediaDevices?.getUserMedia || !onSamples)return;
    let stream,context;
    try{
      stream=await host.navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(session!==current || !canListen()){stream.getTracks().forEach(track=>track.stop());return;}
      context=new Context();const analyser=context.createAnalyser();analyser.fftSize=256;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples=new Uint8Array(analyser.fftSize),m={context,stream,frame:0};meter=m;
      let previous=-Infinity;
      function draw(stamp=0){
        if(meter!==m)return;
        if(stamp-previous>=40){previous=stamp;analyser.getByteTimeDomainData(samples);onSamples(samples);}
        m.frame=host.requestAnimationFrame(draw);
      }
      draw();
    }catch{if(meter?.stream===stream)releaseMeter();else {stream?.getTracks().forEach(track=>track.stop());context?.close().catch(()=>{});}}
  }
  function dropMic(){
    clearTimeout(watchdog);
    if(session){const old=session;session=null;old.onresult=old.onend=old.onerror=old.onstart=null;try{old.abort();}catch{}}
    releaseMeter();
  }
  function silence(){clearTimeout(speechTimer);if(utterance){utterance.onend=utterance.onerror=null;utterance=null;}synth?.cancel();}
  function stop(){epoch++;foreground=false;clearTimeout(restart);dropMic();silence();stateTo(busy?'thinking':'idle');}
  function resume(delay=320){
    clearTimeout(restart);
    if(foreground && canListen() && !busy && !utterance && !session)restart=setTimeout(()=>capture(),delay);
  }
  function failure(code){
    dropMic();
    if(code==='no-speech' && foreground && canListen()){stateTo('idle');resume(800);return;}
    const retryable=['network','aborted'].includes(code);
    const advice={'not-allowed':'Allow microphone access in this site’s browser settings, or type below.',
      'service-not-allowed':'The browser denied its speech service. Type below.',
      'audio-capture':'Check the microphone connection, or type below.','no-speech':'I didn’t hear a clear command.',
      network:'The browser’s speech service is unavailable. You can type the same words.',
      'language-not-supported':'This speech service cannot recognize the selected language. Try typing.'};
    onMessage(advice[code] || 'Listening stopped. Tap the microphone or type.');
    if(retryable && foreground && canListen() && ++retries<=2){stateTo('idle');resume(450*retries);}
    else{foreground=false;stateTo('idle');}
  }
  const isMobileHost=()=>/Android|iPhone|iPad|iPod|Mobile/i.test(host.navigator?.userAgent || '');
  const normSpeech=s=>String(s || '').trim().toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu,'').replace(/\s+/g,' ');
  function capture(){
    if(!canListen() || busy || session)return;
    if(!host.isSecureContext){foreground=false;stateTo('idle');onMessage('Voice recognition requires HTTPS or localhost on phones. Open via HTTPS, or type below.');return;}
    if(!Recognition){foreground=false;stateTo('idle');onMessage('Voice input needs Chrome/Edge on Android or Safari on iOS. You can type below.');return;}
    if(permission?.state==='denied'){failure('not-allowed');return;}
    let r;
    try {
      r=new Recognition();session=r;r.lang=locale();r.continuous=false;r.interimResults=true;r.maxAlternatives=2;
      let final='',interim='',confidence=0,trailingIncomplete=false,competing=false,candidates=[];
      onTranscript('');
      stateTo('starting');
      r.onstart=()=>{if(session!==r)return;stateTo('listening');if(!isMobileHost())startMeter(r);};
      r.onresult=e=>{
        if(session!==r || !canListen())return;
        const results=Array.from(e.results),complete=results.filter(x=>x.isFinal && x[0]?.transcript?.trim());
        const lastFinalIdx=results.reduce((idx,x,i)=>(x.isFinal && x[0]?.transcript?.trim()?i:idx),-1);
        trailingIncomplete=lastFinalIdx>=0 && results.slice(lastFinalIdx+1).some(x=>!x.isFinal && x[0]?.transcript?.trim());
        competing=complete.some(x=>{
          const alt=x[1]?.transcript?.trim();
          if(!alt || normSpeech(x[0].transcript)===normSpeech(alt))return false;
          const c0=Number(x[0].confidence) || 0,c1=Number(x[1].confidence) || 0;
          if(c1>0)return c0-c1<=0.1;
          return !c0 && /\d/.test(x[0].transcript) && /\d/.test(alt);
        });
        candidates=competing?[
          complete.map(x=>x[0]?.transcript.trim() || '').join(' ').trim(),
          complete.map(x=>(x[1]?.transcript || x[0]?.transcript || '').trim()).join(' ').trim()
        ].filter((v,i,a)=>v && a.indexOf(v)===i):[];
        const allText=results.map(x=>x[0]?.transcript?.trim() || '').filter(Boolean).join(' ').trim();
        onTranscript(allText);
        final=complete.map(x=>x[0].transcript.trim()).join(' ').trim();
        interim=complete.length===0?allText:'';
        confidence=complete.length?Math.min(...complete.map(x=>Number(x[0].confidence)||0)):0;
      };
      r.onerror=e=>{if(session===r)failure(e.error);};
      r.onend=async()=>{
        if(session!==r)return;
        session=null;releaseMeter();clearTimeout(watchdog);
        const recognized=final || interim;
        if(!recognized || trailingIncomplete || !canListen()){failure('no-speech');return;}
        const signature=recognized.toLocaleLowerCase().trim(),now=Date.now();
        if(signature===lastFinal && now-lastTime<3500){stateTo('idle');resume();return;}
        onAlternatives?.(candidates);
        lastFinal=competing?'':signature;lastTime=now;retries=0;busy=true;stateTo('thinking');
        const generation=epoch;
        try{await onTurn(recognized,{source:'speech',confidence,foreground,...(competing && {competing:true})});}catch(e){if(generation===epoch)onMessage(e.message);}
        finally{busy=false;if(!disposed && !utterance){stateTo('idle');if(generation===epoch)resume();}}
      };
      r.start();watchdog=setTimeout(()=>{if(session===r)failure('no-speech');},25000);
    }catch(e){failure(['NotAllowedError','SecurityError'].includes(e.name)?'not-allowed':e.name==='NotSupportedError'?'language-not-supported':'audio-capture');}
  }
  function start(continuous=false){
    if(!canListen() || busy)return;
    clearTimeout(restart);silence();dropMic();foreground=continuous;retries=0;capture();
  }
  function endTurn(){if(session){try{session.stop();}catch{failure('aborted');}}}
  function cleanSpeechText(text,lang){
    return String(text || '')
      .replace(/\s*·\s*/g,', ')
      .replace(/(\d+)\s*d(?=\s|$|[),.;:!])/g,lang==='hi' || lang==='hinglish'?'$1 din':'$1 days')
      .replace(/\s*[—–]\s*/g,', ')
      .replace(/\s+/g,' ')
      .trim();
  }
  function say(text,lang,voiceURI,rate=0.98){
    if(!canListen() || !synth || !host.SpeechSynthesisUtterance || !text)return;
    clearTimeout(restart);dropMic();silence();
    const spoken=cleanSpeechText(text,lang);
    const u=new host.SpeechSynthesisUtterance(spoken),tag=(lang==='hinglish'?'hi':lang)+'-IN';
    let voices=[];try{voices=synth.getVoices?.() || [];}catch{/* Device voices may not be ready. Keep the requested locale. */}
    u.lang=tag;u.voice=voices.find(v=>v.voiceURI===voiceURI && v.lang.toLowerCase().startsWith(tag.slice(0,2))) ||
      voices.find(v=>v.lang.toLowerCase()===tag.toLowerCase()) ||
      (lang==='hinglish' && voices.find(v=>v.lang.toLowerCase()==='en-in')) ||
      voices.find(v=>v.lang.toLowerCase().startsWith(tag.slice(0,2))) || null;
    u.rate=rate;utterance=u;stateTo('speaking');
    const finish=()=>{if(utterance!==u)return;clearTimeout(speechTimer);utterance=null;stateTo('idle');resume();};
    u.onend=finish;
    u.onerror=()=>{if(utterance!==u)return;finish();onMessage('Voice playback is unavailable. Your reply is still visible on screen.');};
    try{synth.speak(u);speechTimer=setTimeout(()=>{if(utterance===u){silence();stateTo('idle');resume();}},Math.max(8000,text.length*130));}
    catch{u.onerror?.();}
  }
  const suspend=()=>{stop();onSuspend?.();};
  const visibility=()=>{if(doc.hidden)suspend();};
  const permissionChange=()=>{if(permission?.state==='denied'){stop();onMessage('Microphone permission is blocked. Type below or change this site’s permission.');}};
  if(host.navigator.permissions)Promise.resolve().then(()=>host.navigator.permissions.query({name:'microphone'})).then(p=>{
    if(disposed)return;permission=p;p.addEventListener?.('change',permissionChange);permissionChange();
  }).catch(()=>{});
  doc.addEventListener('visibilitychange',visibility);doc.addEventListener('freeze',suspend);host.addEventListener('pagehide',suspend);
  return {start,stop,endTurn,say,get state(){return state;},get foreground(){return foreground;},
    privacy(on){privateMode=on;if(on)stop();},
    dispose(){disposed=true;stop();permission?.removeEventListener?.('change',permissionChange);doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('freeze',suspend);host.removeEventListener('pagehide',suspend);}
  };
}
