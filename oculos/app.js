import {pinchRatio,nextPinch,cameraRect,mapPoint,hitTest} from './gestures.js';
import {PCLink,fitScreen,screenPoint,isLocalServer} from './pc.js?v=031';
const $=id=>document.getElementById(id);
const canvas=$('view'),ctx=canvas.getContext('2d',{alpha:true}),video=$('camera'),rightVideo=$('cameraRight');
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LINKS=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
let stream=null, detector=null, requesting=false, loading=false, active=false, demo=false, dual=false, panel='home', count=0, target=0, tracks=[], serial=0, session=0, lastVideo=-1,lastInfer=0,renderCount=0,inferCount=0,lastStat=performance.now(),fps=0,hz=0,flash='',flashAt=0, noticeTimer;
const settings={offset:0,threshold:.27,bones:true,mirror:false,quality:0,aiSize:0,engine:'worker',palm:true,oneHand:false,smooth:true};
let worker=null,workerReady=false,busy=false,workerTimer=null,engineGeneration=0,autoSize=480,autoHz=15,lastResult=0,resultAge=0,avgDuration=0,lastDraw=0,layoutDirty=true;
let renderTracks=[],lastVisual=0,pendingPCClick=null;
let windowPose={x:0,y:0,scale:1},drag=null,palmSince=0,palmLatched=false;
let headEnabled=false,headBase=null,headCurrent=null,headShift={x:0,y:0};
const inputCanvas=document.createElement('canvas'),inputCtx=inputCanvas.getContext('2d',{alpha:false});
const pc=new PCLink(link=>{
  $('pcMessage').textContent=link.message;
  $('pair').disabled=link.paired||!!link.request||!isLocalServer(globalThis.location);
  $('pcOpen').disabled=!link.paired;$('pcDisconnect').disabled=!link.paired&&!link.request;
  $('pcButton').textContent=link.paired?'▣ PC conectado':'▣ PC';
});
function pcDrawer(open){
  $('pcDrawer').hidden=!open;
  if(open){setDrawer(false);pc.setVisible(false);pendingPCClick=null;
    $('pcHelp').textContent=isLocalServer(globalThis.location)?'Informe o código exibido no Windows e confirme o pedido no PC.':'Esta página não está no servidor local. Abra o endereço HTTPS:8443 mostrado pelo FGC Reality Server.';}
  pc.changed();
}
function openMonitor(){
  if(!pc.paired){pcDrawer(true);return;}
  if(!active&&!demo)enterDemo();
  panel='pc';windowPose={x:0,y:0,scale:1};pcDrawer(false);
}
function syncCamera(){
  const layer=$('cameraLayer');layer.style.setProperty('--mirror',settings.mirror?-1:1);
  video.style.setProperty('--eye-shift',dual?(-settings.offset)+'%':'0%');
  rightVideo.style.setProperty('--eye-shift',settings.offset+'%');
  if(dual&&active&&stream){if(rightVideo.srcObject!==stream){rightVideo.srcObject=stream;rightVideo.play().catch(()=>{});}}
  else if(rightVideo.srcObject){rightVideo.pause();rightVideo.srcObject=null;}
}
function closeAI(){engineGeneration++;clearTimeout(workerTimer);if(worker){worker.terminate();worker=null;}workerReady=false;busy=false;
  if(detector){detector.close();detector=null;}loading=false;avgDuration=0;resultAge=0;lastResult=0;resetTracking();
}
function aiFailure(error){console.warn('Worker indisponível',error);closeAI();
  if(active&&settings.engine==='worker'){notice('Worker indisponível. Tentando modo de compatibilidade.');loadAI(session,true);}
  else if(active){$('aiStatus').textContent='IA indisponível';$('retry').hidden=false;notice('Erro na IA. Verifique internet e recarregue nos ajustes.',true);}
}

const targets=[[.25,.65],[.77,.33],[.25,.32],[.75,.65],[.5,.72]];
let layout={width:1,height:1,eye:1},pointer=null, lastAction=0, aiBackend='';
function notice(msg,permanent=false){clearTimeout(noticeTimer);$('notice').textContent=msg;$('notice').hidden=false;if(!permanent)noticeTimer=setTimeout(()=>$('notice').hidden=true,4500);}
function status(camera,ai,on=false){$('cameraStatus').textContent=camera;$('aiStatus').textContent=ai;$('cameraDot').classList.toggle('active',on);}
function sync(){ $('mode').setAttribute('aria-pressed',String(dual));$('mode').textContent=dual?'▣ Modo normal':'◫ Óculos';$('app').classList.toggle('dual',dual);$('stop').disabled=!active&&!demo&&!loading&&!requesting;layoutDirty=true;syncCamera(); }
function resetTracking(){tracks=[];renderTracks=[];pendingPCClick=null;lastVideo=-1;lastInfer=0;drag=null;palmSince=0;palmLatched=false;}
async function loadAI(token,forceMain=false){
  if(loading||!active)return;loading=true;$('retry').hidden=true;sync();$('aiStatus').textContent='Carregando IA…';
  const gen=++engineGeneration;
  if(!forceMain&&settings.engine==='worker'&&typeof Worker==='function'&&typeof createImageBitmap==='function'){
    try{
      worker=new Worker('./ai-worker.js?v=03');
      worker.onmessage=({data})=>{
        if(gen!==engineGeneration||token!==session)return;
        if(data.type==='ready'){
          clearTimeout(workerTimer);workerReady=true;loading=false;aiBackend='Worker '+data.backend;
          $('aiStatus').textContent=aiBackend;$('engineInfo').textContent='Web Worker ativo ('+data.backend+').';sync();notice('IA pronta em segundo plano.');
        }else if(data.type==='result'){
          clearTimeout(workerTimer);busy=false;inferCount++;lastResult=performance.now();resultAge=lastResult-data.timestamp;
          avgDuration=avgDuration?avgDuration*.8+data.duration*.2:data.duration;
          applyLandmarks(data.landmarks,layout.eye,layout.height);
        }else if(data.type==='error')aiFailure(data.message);
      };
      worker.onerror=e=>{if(gen===engineGeneration)aiFailure(e.message);};
      workerTimer=setTimeout(()=>{if(gen===engineGeneration)aiFailure('tempo de carga excedido');},45000);
      worker.postMessage({type:'init',numHands:settings.oneHand?1:2});return;
    }catch(e){aiFailure(e);return;}
  }
  let model;
  try{
    const {FilesetResolver,HandLandmarker}=await import(CDN+'/vision_bundle.mjs');
    const files=await FilesetResolver.forVisionTasks(CDN+'/wasm');
    const opts={runningMode:'VIDEO',numHands:settings.oneHand?1:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5};
    try{model=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'GPU'}});aiBackend='Principal GPU';}
    catch(e){model=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'CPU'}});aiBackend='Principal CPU';}
    if(gen!==engineGeneration||token!==session||!active){model.close();return;}
    detector=model;resetTracking();$('aiStatus').textContent=aiBackend;$('engineInfo').textContent='Modo compatibilidade: IA na thread principal, limitada a 10 Hz.';notice('IA pronta em modo compatibilidade.');
  }catch(e){console.error(e);if(gen===engineGeneration&&token===session){$('aiStatus').textContent='IA indisponível';$('retry').hidden=false;notice('Não foi possível carregar a IA. Verifique a internet e recarregue nos ajustes.',true);}}
  finally{if(gen===engineGeneration){loading=false;sync();}}
}
async function start(){
  if(active||loading||requesting)return;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){notice('Abra em HTTPS (GitHub Pages) ou localhost para liberar a câmera.',true);return;}
  const token=++session;requesting=true;$('demo').disabled=true;$('start').disabled=true;sync();$('start').firstChild.textContent='Solicitando câmera… ';
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}}});
    if(token!==session){s.getTracks().forEach(t=>t.stop());return;}
    stream=s;video.srcObject=s;await video.play();
    if(token!==session)return;
    active=true;demo=false;panel='home';count=0;target=0;windowPose={x:0,y:0,scale:1};$('welcome').hidden=true;status('Câmera ativa','Carregando IA…',true);sync();
    s.getVideoTracks()[0].addEventListener('ended',()=>{if(stream===s){stop();notice('Câmera desconectada. Inicie novamente.');}});
    loadAI(token);
  }catch(e){console.error(e);if(token===session){stop();notice(e.name==='NotAllowedError'?'Permissão negada. Autorize a câmera nas configurações do Chrome.':'Câmera indisponível. Feche outros aplicativos e tente novamente.',true);}}
  finally{requesting=false;$('demo').disabled=false;sync();$('start').disabled=false;$('start').firstChild.textContent='Ativar câmera e IA ';}
}
function stop(){
  pc.disconnect();pcDrawer(false);pendingPCClick=null;
  session++;active=false;demo=false;dual=false;panel='home';resetTracking();pointer=null;
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.pause();video.srcObject=null;
  closeAI();headEnabled=false;headBase=null;headShift={x:0,y:0};$('head').textContent='Ativar movimento da cabeça';$('welcome').hidden=false;$('retry').hidden=true;status('Câmera desligada','IA inativa');setDrawer(false);$('notice').hidden=true;sync();
}
function enterDemo(){if(requesting||loading||active)return;demo=true;panel='home';count=0;target=0;windowPose={x:0,y:0,scale:1};$('welcome').hidden=true;status('Demonstração','IA inativa');sync();notice('Modo demonstração: toque nos botões. Não simula reconhecimento de mãos.');}
function switchMode(){dual=!dual;sync();if(dual&&innerHeight>innerWidth)notice('Gire o celular para a horizontal para usar os dois olhos.');}
function setDrawer(open){if(open){$('pcDrawer').hidden=true;pc.setVisible(false);pendingPCClick=null;}$('drawer').hidden=!open;$('settings').setAttribute('aria-expanded',String(open));}
async function fullscreen(){
  try{if(document.fullscreenElement){await document.exitFullscreen();return;}
    if(!document.documentElement.requestFullscreen)throw Error('Fullscreen indisponível');
    await document.documentElement.requestFullscreen();
    try{await screen.orientation?.lock?.('landscape');}catch{}
  }catch{notice('Tela cheia indisponível neste navegador. Gire o celular manualmente.');}
}
function setSettings(){ $('offset').value=settings.offset;$('offsetValue').value=settings.offset.toLocaleString('pt-BR')+'%';$('sensitivity').value=settings.threshold;$('sensitivityValue').value=settings.threshold.toLocaleString('pt-BR');$('bones').checked=settings.bones;$('mirror').checked=settings.mirror;$('quality').value=settings.quality;$('aiSize').value=settings.aiSize;$('engine').value=settings.engine;$('palm').checked=settings.palm;$('oneHand').checked=settings.oneHand;$('smooth').checked=settings.smooth;$('aiSizeValue').value=(settings.aiSize||autoSize)+' px';syncCamera();}
$('start').onclick=start;$('demo').onclick=enterDemo;$('stop').onclick=stop;$('mode').onclick=switchMode;$('full').onclick=fullscreen;$('settings').onclick=()=>setDrawer($('drawer').hidden);$('closeSettings').onclick=()=>setDrawer(false);
$('offset').oninput=e=>{settings.offset=+e.target.value;setSettings();};$('sensitivity').oninput=e=>{settings.threshold=+e.target.value;setSettings();};$('bones').onchange=e=>settings.bones=e.target.checked;$('mirror').onchange=e=>{settings.mirror=e.target.checked;resetTracking();};$('quality').onchange=e=>{settings.quality=+e.target.value;};$('aiSize').onchange=e=>{settings.aiSize=+e.target.value;setSettings();};
$('pcButton').onclick=()=>{if(pc.paired)openMonitor();else pcDrawer(true);};
$('pcClose').onclick=()=>pcDrawer(false);
$('pair').onclick=()=>pc.pair($('pairCode').value.trim());$('pcOpen').onclick=openMonitor;
$('pcDisconnect').onclick=()=>pc.disconnect();$('oneHand').onchange=e=>{settings.oneHand=e.target.checked;if(active){closeAI();loadAI(session);}};
$('smooth').onchange=e=>settings.smooth=e.target.checked;
$('palm').onchange=e=>{settings.palm=e.target.checked;palmSince=0;};
$('engine').onchange=e=>{settings.engine=e.target.value;if(active){closeAI();loadAI(session);}};
$('center').onclick=()=>{windowPose={x:0,y:0,scale:1};headBase=headCurrent;headShift={x:0,y:0};notice('Janela centralizada.');};
$('head').onclick=async()=>{if(headEnabled){headEnabled=false;headShift={x:0,y:0};$('head').textContent='Ativar movimento da cabeça';return;}
  try{if(typeof DeviceOrientationEvent==='undefined')throw Error('Sensor indisponível');if(typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted')throw Error('Permissão negada');
  headEnabled=true;headBase=headCurrent;headShift={x:0,y:0};$('head').textContent='Desativar movimento da cabeça';notice('Sensor experimental: olhe para frente e recentre. Se não mover, seu navegador pode bloquear o sensor.');}catch(e){notice('Sensor de orientação não disponível.');}};
window.addEventListener('deviceorientation',e=>{if(e.alpha==null||e.beta==null||e.gamma==null)return;headCurrent={a:e.alpha,b:e.beta,g:e.gamma,angle:screen.orientation?.angle||0};if(headEnabled&&!headBase)headBase=headCurrent;});

$('reset').onclick=()=>{Object.assign(settings,{offset:0,threshold:.27,bones:true,mirror:false,quality:0,aiSize:0,engine:'worker',palm:true,oneHand:false,smooth:true});autoSize=480;autoHz=15;setSettings();if(active){closeAI();loadAI(session);}};$('retry').onclick=()=>{if(active){closeAI();loadAI(session);}};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(active||demo||loading||requesting||pc.paired||pc.request))stop();});
window.addEventListener('pagehide',stop);
function resize(){if(!layoutDirty)return;layoutDirty=false;const r=canvas.getBoundingClientRect();const scale=Math.min(devicePixelRatio||1,1,960/Math.max(1,r.width),540/Math.max(1,r.height));const w=Math.max(1,Math.round(r.width*scale)),h=Math.max(1,Math.round(r.height*scale));if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}layout={width:w,height:h,eye:dual?w/2:w};}
new ResizeObserver(()=>layoutDirty=true).observe(canvas);window.addEventListener('resize',()=>layoutDirty=true);
function round(x,y,w,h,r=10){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));}
function box(x,y,w,h,fill,stroke,r=10){round(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
function txt(value,x,y,size,color='#eaf7ff',align='left',bold=false){ctx.fillStyle=color;ctx.font=(bold?'700 ':'500 ')+size+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(value,x,y);}
function circle(x,y,r,color,fill=true){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);if(fill){ctx.fillStyle=color;ctx.fill();}else{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();}}
function sceneButtons(w,h){
  const s=Math.max(.34,Math.min(1.36,w/480,h/340)*windowPose.scale), pw=panel==='pc'?Math.min(w*.94,w*.84*windowPose.scale):Math.min(w*.94,380*s),ph=panel==='pc'?Math.min(h*.87,h*.80*windowPose.scale):192*s,x=Math.max(0,Math.min(w-pw,(w-pw)/2+(windowPose.x+headShift.x)*w)),y=Math.max(26*s,Math.min(h-ph,Math.max(32*s,(h-ph)/2-12*s)+(windowPose.y+headShift.y)*h));
  let b=[];
  const add=(id,label,x,y,w,h)=>b.push({id,label,x,y,w,h});
  if(panel==='home'){
    const gap=6*s,bw=(pw-24*s-3*gap)/4;
    ['Painel','Alvos','PC','Ajustes'].forEach((l,i)=>add(['dashboard','game','pc','config'][i],l,x+12*s+i*(bw+gap),y+80*s,bw,60*s));
  }else if(panel==='dashboard'){
    add('increment','+ 1',x+16*s,y+110*s,pw-32*s,48*s);add('home','Voltar',x+16*s,y+16*s,76*s,28*s);
  }else if(panel==='config'){
    const bw=(pw-42*s)/2;
    add('bones','Pontos '+(settings.bones?'ON':'OFF'),x+16*s,y+65*s,bw,40*s);add('mode',dual?'Normal':'Óculos',x+26*s+bw,y+65*s,bw,40*s);
    add('offsetMinus','Separar −',x+16*s,y+115*s,bw,38*s);add('offsetPlus','Separar +',x+26*s+bw,y+115*s,bw,38*s);add('home','Voltar',x+16*s,y+16*s,76*s,28*s);
  }else if(panel==='pc'){
    const bw=Math.min(pw*.30,116*s),bh=30*s;
    add('home','Voltar',x+6*s,y+5*s,bw,bh);
    add('pcConnect',pc.paired?'Conexão':'Parear',x+pw-bw-6*s,y+5*s,bw,bh);
    if(pc.paired)add('pcArm',pc.armed?'Pausar mouse':'Ativar mouse',x+pw/2-bw/2,y+ph-bh-5*s,bw,bh);
  }else if(panel==='game'){
    const [tx,ty]=targets[target%targets.length],d=64*s;add('target','ALVO',w*tx-d/2,h*ty-d/2,d,d);add('home','Voltar',w*.5-46*s,35*s,92*s,32*s);
  }
  const frame=panel==='pc'?fitScreen(x+6*s,y+39*s,pw-12*s,Math.max(1,ph-79*s),pc.bitmap?.width||16,pc.bitmap?.height||9):null;
  return {b,s,pw,ph,x,y,header:{x,y,w:pw,h:panel==='pc'?36*s:48*s},frame};
}
function action(id){
  const now=performance.now();if(now-lastAction<230)return;lastAction=now;
  if(id==='pc'){if(pc.paired)openMonitor();else pcDrawer(true);}
  else if(id==='pcConnect')pcDrawer(true);
  else if(id==='pcArm'){pendingPCClick=null;pc.toggle();}
  else if(id==='dashboard'||id==='game'||id==='home'||id==='config'){panel=id;pendingPCClick=null;if(panel!=='pc')pc.setVisible(false);}
  else if(id==='increment')count++;
  else if(id==='target'){count++;target++;}
  else if(id==='mode')switchMode();
  else if(id==='bones'){settings.bones=!settings.bones;setSettings();}
  else if(id==='offsetMinus'||id==='offsetPlus'){settings.offset=Math.max(-8,Math.min(8,settings.offset+(id==='offsetPlus'?1:-1)));setSettings();}
  flash=id;flashAt=now;
}
function drawUI(w,h,sc,now){
  const {b,s,pw,ph,x,y}=sc, f=n=>Math.max(8,n*s);
  box(8*s,8*s,Math.min(164*s,w*.48),24*s,'#071522dd','#416782',5*s);
  txt(demo?'DEMO · TOQUE':fps+' FPS · '+tracks.length+' MÃOS',16*s,20*s,f(10),'#a8eaff');
  const gesture=tracks.some(t=>t.pinched)?'PINÇA':tracks.length?'RASTREANDO':demo?'DEMO':'SEM MÃOS';
  txt(gesture,w-12*s,20*s,f(10),'#d3e9f5','right',true);
  if(panel!=='game'){
    box(x,y,pw,ph,'#081a2bed','#487998',16*s);
    if(panel==='home'){
      txt('FGC REALITY',x+pw/2,y+27*s,f(18),'#effaff','center',true);
      txt('Selecione com uma pinça',x+pw/2,y+52*s,f(11),'#9ec4da','center');
      txt('Pinça no título: mover',x+pw/2,y+160*s,f(10),'#8fb2c8','center');
    }else if(panel==='pc'){
      const r=sc.frame;txt('MONITOR PC',x+pw/2,y+20*s,f(11),'#c8f4ff','center',true);
      ctx.fillStyle='#02080f';ctx.fillRect(r.x,r.y,r.w,r.h);
      if(pc.fresh){
        ctx.drawImage(pc.bitmap,r.x,r.y,r.w,r.h);
        if(pc.cursor){const cx=r.x+pc.cursor.x*r.w,cy=r.y+pc.cursor.y*r.h;circle(cx,cy,Math.max(4,6*s),'#68e7ff',false);}
      }else{txt(pc.paired?'Aguardando imagem…':'Pareie o computador',r.x+r.w/2,r.y+r.h/2,f(12),'#b7d8ed','center');}
      if(pc.paired)txt(pc.fps+' FPS PC',x+8*s,y+ph-20*s,f(9),'#91c1d7');
      if(pc.armed)txt('ATIVO',x+pw-8*s,y+ph-20*s,f(9),'#65ffbe','right',true);
    }else if(panel==='dashboard'){
      txt('Toques de teste',x+pw/2,y+58*s,f(12),'#b0d5ed','center');txt(String(count),x+pw/2,y+82*s,f(28),'#6dd8ff','center',true);
    }else{
      txt('Configurar',x+pw-16*s,y+30*s,f(15),'#effaff','right',true);
      txt('Separação: '+settings.offset+'% (modo óculos)',x+pw/2,y+171*s,f(10),'#a6cce3','center');
    }
  }else{
    txt('PONTOS '+count,w/2,82*s,f(13),'#b8eaff','center',true);
    txt('Faça pinça dentro do alvo',w/2,h-22*s,f(11),'#c0e5fa','center');
  }
  const rect=cameraRect(w,h,video.videoWidth||1280,video.videoHeight||720);
  const cursors=(settings.smooth?renderTracks:tracks).map(t=>mapPoint(t.cursor,rect,settings.mirror));
  if(pointer)cursors.push(pointer);
  for(const k of b){
    const hover=cursors.some(p=>hitTest([k],p.x,p.y)), glow=flash===k.id&&now-flashAt<300;
    box(k.x,k.y,k.w,k.h,glow?'#55ccff':hover?'#24567a':'#14354f',hover||glow?'#80e6ff':'#456a85',10*s);
    txt(k.label,k.x+k.w/2,k.y+k.h/2,f(k.label.length>12?10:12),glow?'#061525':'#eefaff','center',true);
  }
}
function drawEye(x,w,h,shift,now){
  ctx.save();ctx.beginPath();ctx.rect(x,0,w,h);ctx.clip();ctx.translate(x+shift,0);
  // Entire view shifts together, preserving alignment between UI and hand cursor.
  
  const r=cameraRect(w,h,video.videoWidth||1280,video.videoHeight||720);
  if(active&&video.readyState>=2){/* Camera is composited directly by the browser, not drawn into the canvas. */}
  else{
    const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#102539');g.addColorStop(1,'#060f1b');ctx.fillStyle=g;ctx.fillRect(-Math.abs(shift),0,w+2*Math.abs(shift),h);
    ctx.strokeStyle='#4692bb18';ctx.lineWidth=1;for(let i=0;i<w;i+=36){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,h);ctx.stroke();}for(let j=0;j<h;j+=36){ctx.beginPath();ctx.moveTo(0,j);ctx.lineTo(w,j);ctx.stroke();}
  }
  if(active||demo){
    const sc=sceneButtons(w,h);drawUI(w,h,sc,now);
    for(const t of settings.smooth?renderTracks:tracks){
      const p=settings.bones?t.points.map(p=>mapPoint(p,r,settings.mirror)):[];
      if(settings.bones){ctx.strokeStyle=t.pinched?'#6df9c0':'#67d6ff';ctx.lineWidth=Math.max(1,w/420);ctx.beginPath();for(const [i,j] of LINKS){ctx.moveTo(p[i].x,p[i].y);ctx.lineTo(p[j].x,p[j].y);}ctx.stroke();ctx.beginPath();const rad=Math.max(1.5,w/230);for(const q of p){ctx.moveTo(q.x+rad,q.y);ctx.arc(q.x,q.y,rad,0,Math.PI*2);}ctx.fillStyle='#c8f7ff';ctx.fill();}
      const c=mapPoint(t.cursor,r,settings.mirror),radius=Math.max(7,w/56);circle(c.x,c.y,radius,t.pinched?'#5effb4':'#78d9ff',false);circle(c.x,c.y,3,t.pinched?'#5effb4':'#e4faff');
    }
  }
  ctx.restore();
}
function applyLandmarks(landmarks,w,h){
  if(!active||!video.videoWidth)return;
    const old=tracks, used=new Set();const r=cameraRect(w,h,video.videoWidth,video.videoHeight);
    const next=[];const sc=sceneButtons(w,h);let clicks=[];
    // Wrist proximity matches tracks across frames rather than relying on result order.
    for(const points of landmarks||[]){
      let prev=null,best=.20;
      for(const t of old){if(used.has(t.id))continue;const d=Math.hypot(t.points[0].x-points[0].x,t.points[0].y-points[0].y);if(d<best){best=d;prev=t;}}
      if(prev)used.add(prev.id);
      const ratio=pinchRatio(points,video.videoWidth,video.videoHeight),pinched=nextPinch(prev?.pinched||false,ratio,settings.threshold);
      const c={x:(points[4].x+points[8].x)/2,y:(points[4].y+points[8].y)/2};
      const cursor=prev?{x:prev.cursor.x*.35+c.x*.65,y:prev.cursor.y*.35+c.y*.65}:c;
      const t={id:prev?.id||++serial,points,cursor,pinched};
      // A newly seen closed hand cannot click; release it, then pinch.
      if(prev&&!prev.pinched&&pinched&&$('drawer').hidden){const q=mapPoint(cursor,r,settings.mirror);clicks.push({q,id:t.id});}
      next.push(t);
    }
    tracks=next;handleGestures(next,clicks,r,sc,w,h);
}
function handleGestures(next,clicks,r,sc,w,h){
  if(!$('drawer').hidden||!$('pcDrawer').hidden){drag=null;pendingPCClick=null;return;}
  const now=performance.now(),pts=next.filter(t=>t.pinched).map(t=>({id:t.id,...mapPoint(t.cursor,r,settings.mirror)}));
  const inside=(q,b)=>q.x>=b.x&&q.x<=b.x+b.w&&q.y>=b.y&&q.y<=b.y+b.h;
  if(next.length!==1)pendingPCClick=null;
  if(panel!=='game'){
    if(pts.length===2&&pts.every(q=>inside(q,{x:sc.x,y:sc.y,w:sc.pw,h:sc.ph}))&&(!drag||drag.kind!=='scale')){
      pendingPCClick=null;drag={kind:'scale',ids:pts.map(q=>q.id),distance:Math.max(10,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)),scale:windowPose.scale};
    }
    if(drag?.kind==='scale'){
      if(drag.ids.every(id=>pts.some(q=>q.id===id))){windowPose.scale=Math.max(.65,Math.min(1.25,drag.scale*Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)/drag.distance));return;}drag=null;return;
    }
    if(drag?.kind==='move'){
      const q=pts.find(q=>q.id===drag.id);if(q){windowPose.x=Math.max(-.45,Math.min(.45,drag.x+(q.x-drag.q.x)/w));windowPose.y=Math.max(-.45,Math.min(.45,drag.y+(q.y-drag.q.y)/h));return;}drag=null;
    }
    const grab=clicks.find(c=>inside(c.q,sc.header)&&!hitTest(sc.b,c.q.x,c.q.y));
    if(grab){pendingPCClick=null;drag={kind:'move',id:grab.id,q:grab.q,x:windowPose.x,y:windowPose.y};return;}
  }
  let clickedUI=false;
  for(const c of clicks){const b=hitTest(sc.b,c.q.x,c.q.y);if(b){action(b.id);pendingPCClick=null;clickedUI=true;break;}}
  if(panel==='pc'&&pc.armed&&pc.fresh&&!clickedUI&&next.length===1){
    const t=next[0],p=screenPoint(mapPoint(t.cursor,r,settings.mirror),sc.frame);
    if(p&&t.pinched&&clicks.some(c=>c.id===t.id)){pendingPCClick={id:t.id,p,time:now};}
    else if(!t.pinched){
      if(p&&pendingPCClick&&pendingPCClick.id===t.id&&now-pendingPCClick.time<=900&&Math.hypot(p.x-pendingPCClick.p.x,p.y-pendingPCClick.p.y)<.09)pc.send(p,'click');
      else if(p)pc.send(p,'move');
      pendingPCClick=null;
    }else if(!p)pendingPCClick=null;
  }else pendingPCClick=null;
  const open=next.some(t=>!t.pinched&&isPalm(t.points));
  if(settings.palm&&open){if(!palmSince)palmSince=now;if(!palmLatched&&now-palmSince>650){panel='home';pc.setVisible(false);pendingPCClick=null;palmLatched=true;}}
  else {palmSince=0;palmLatched=false;}
}
function isPalm(p){const d=(a,b)=>Math.hypot((p[a].x-p[b].x)*video.videoWidth,(p[a].y-p[b].y)*video.videoHeight);
  return [8,12,16,20].every(i=>d(0,i)>d(0,i-2)*1.18)&&d(4,17)>d(0,9)*.65;
}
function infer(now,w,h){
  if(!active||(!workerReady&&!detector)||busy||video.readyState<2||video.currentTime===lastVideo)return;
  const maxHz=detector?Math.min(10,settings.quality||10):settings.quality||autoHz;
  if(now-lastInfer<1000/maxHz-1)return;
  lastVideo=video.currentTime;lastInfer=now;
  const long=settings.aiSize||autoSize,ratio=Math.min(1,long/Math.max(video.videoWidth,video.videoHeight));
  const iw=Math.max(1,Math.round(video.videoWidth*ratio)),ih=Math.max(1,Math.round(video.videoHeight*ratio));
  const stamp=performance.now();
  if(workerReady){
    busy=true;const gen=engineGeneration,wr=worker;
    createImageBitmap(video,{resizeWidth:iw,resizeHeight:ih,resizeQuality:'low'}).then(bitmap=>{
      if(gen!==engineGeneration||wr!==worker||!active){bitmap.close();return;}
      try{wr.postMessage({type:'frame',bitmap,timestamp:stamp},[bitmap]);workerTimer=setTimeout(()=>{if(gen===engineGeneration)aiFailure('tempo de inferência excedido');},4000);}
      catch(e){bitmap.close();aiFailure(e);}
    }).catch(e=>{if(gen===engineGeneration)aiFailure(e);});
  }else{
    try{if(inputCanvas.width!==iw||inputCanvas.height!==ih){inputCanvas.width=iw;inputCanvas.height=ih;}inputCtx.drawImage(video,0,0,iw,ih);
      const t=performance.now(),res=detector.detectForVideo(inputCanvas,stamp);inferCount++;lastResult=performance.now();resultAge=lastResult-stamp;avgDuration=avgDuration?avgDuration*.8+(lastResult-t)*.2:lastResult-t;applyLandmarks(res.landmarks,w,h);
    }catch(e){console.error(e);closeAI();$('aiStatus').textContent='IA interrompida';$('retry').hidden=false;notice('Recarregue a IA nos ajustes.',true);}
  }
}
function touchPos(e){const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height,w=layout.eye,eye=dual&&x>=w?1:0,shift=dual?(eye===0?-1:1)*w*settings.offset/100:0;return {x:x-eye*w-shift,y};}
canvas.addEventListener('pointermove',e=>{pointer=touchPos(e);});
canvas.addEventListener('pointerleave',()=>pointer=null);
canvas.addEventListener('pointerdown',e=>{if(!(active||demo)||!$('drawer').hidden||!$('pcDrawer').hidden)return;const p=touchPos(e);const sc=sceneButtons(layout.eye,layout.height),b=hitTest(sc.b,p.x,p.y);if(b)action(b.id);else if(panel==='pc')pc.send(screenPoint(p,sc.frame),'click');});
function frame(now){
  resize();if(now-lastDraw<1000/30-1){requestAnimationFrame(frame);return;}lastDraw=now;
  const {width:w,height:h,eye}=layout;ctx.clearRect(0,0,w,h);
  pc.setVisible(panel==='pc'&&(active||demo)&&$('drawer').hidden&&$('pcDrawer').hidden);
  const dt=Math.min(100,Math.max(0,now-lastVisual));lastVisual=now;
  const amount=1-Math.exp(-dt/44),mix=(a,b)=>({x:a.x+(b.x-a.x)*amount,y:a.y+(b.y-a.y)*amount});
  renderTracks=tracks.map(t=>{const old=renderTracks.find(o=>o.id===t.id);return old?{...t,cursor:mix(old.cursor,t.cursor),points:t.points.map((p,i)=>mix(old.points[i],p))}:t;});
  if(headEnabled&&headBase&&headCurrent){const diff=(a,b)=>((a-b+540)%360)-180;const yaw=diff(headCurrent.a,headBase.a),pitch=headCurrent.angle%180?diff(headCurrent.g,headBase.g):diff(headCurrent.b,headBase.b);headShift.x=headShift.x*.8+Math.max(-.45,Math.min(.45,-yaw/90))*.2;headShift.y=headShift.y*.8+Math.max(-.45,Math.min(.45,(headCurrent.angle===90?-pitch:pitch)/90))*.2;}
  if(lastResult&&now-lastResult>500){tracks=[];renderTracks=[];drag=null;pendingPCClick=null;}
  infer(now,eye,h);const we=dual?w/2:w, shift=dual?we*settings.offset/100:0;
  drawEye(0,we,h,-shift,now);if(dual){drawEye(we,we,h,shift,now);ctx.fillStyle='#02050a';ctx.fillRect(we-2,0,4,h);}
  renderCount++;
  if(now-lastStat>=1000){const seconds=(now-lastStat)/1000;fps=Math.round(renderCount/seconds);hz=Math.round(inferCount/seconds);$('fps').textContent=fps+' FPS';$('rate').textContent='IA '+hz+' Hz';$('tracking').textContent=tracks.length+(tracks.length===1?' mão':' mãos');$('latency').textContent=lastResult?Math.round(resultAge)+' ms':'— ms';
    if(active&&workerReady&&lastResult&&!settings.quality){if(fps<23||avgDuration>80)autoHz=Math.max(8,autoHz-2);else if(fps>=28&&avgDuration<55)autoHz=Math.min(20,autoHz+1);}
    if(active&&lastResult&&!settings.aiSize){if(fps<24||avgDuration>95)autoSize=320;else if(fps>=28&&avgDuration<45)autoSize=480;$('aiSizeValue').value=autoSize+' px';}
    lastStat=now;renderCount=0;inferCount=0;}
  requestAnimationFrame(frame);
}
setSettings();sync();pc.changed();requestAnimationFrame(frame);
