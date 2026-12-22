import {pinchRatio,nextPinch,cameraRect,mapPoint,hitTest} from './gestures.js';
const $=id=>document.getElementById(id);
const canvas=$('view'),ctx=canvas.getContext('2d',{alpha:false}),video=$('camera');
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LINKS=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
let stream=null, detector=null, requesting=false, loading=false, active=false, demo=false, dual=false, panel='home', count=0, target=0, tracks=[], serial=0, session=0, lastVideo=-1,lastInfer=0,interval=50,renderCount=0,inferCount=0,lastStat=performance.now(),fps=0,hz=0,flash='',flashAt=0, noticeTimer;
const settings={offset:0,threshold:.27,bones:true,mirror:false,quality:20};
const targets=[[.25,.65],[.77,.33],[.25,.32],[.75,.65],[.5,.72]];
let buttons=[],layout={width:1,height:1,eye:1},pointer=null, lastAction=0, aiBackend='';
function notice(msg,permanent=false){clearTimeout(noticeTimer);$('notice').textContent=msg;$('notice').hidden=false;if(!permanent)noticeTimer=setTimeout(()=>$('notice').hidden=true,4500);}
function status(camera,ai,on=false){$('cameraStatus').textContent=camera;$('aiStatus').textContent=ai;$('cameraDot').classList.toggle('active',on);}
function sync(){ $('mode').setAttribute('aria-pressed',String(dual));$('mode').textContent=dual?'▣ Modo normal':'◫ Óculos';$('app').classList.toggle('dual',dual);$('stop').disabled=!active&&!demo&&!loading&&!requesting; }
function resetTracking(){tracks=[];lastVideo=-1;lastInfer=0;}
async function loadAI(token){
  if(loading)return;loading=true;$('retry').hidden=true;sync();$('aiStatus').textContent='Carregando IA…';
  let model;
  try {
    const {FilesetResolver,HandLandmarker}=await import(CDN+'/vision_bundle.mjs');
    const files=await FilesetResolver.forVisionTasks(CDN+'/wasm');
    const opts={runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5};
    try{model=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'GPU'}});aiBackend='GPU';}
    catch(e){console.warn('GPU indisponível; tentando CPU',e);model=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'CPU'}});aiBackend='CPU';}
    if(token!==session||!active){model.close();return;}
    detector=model;resetTracking();$('aiStatus').textContent='IA '+aiBackend;notice('IA pronta. Aponte o indicador e faça uma pinça para selecionar.');
  } catch(e){console.error(e);if(token===session&&active){$('aiStatus').textContent='IA indisponível';$('retry').hidden=false;notice('Não foi possível carregar a IA. Verifique a internet e tente recarregar nos ajustes.',true);}}
  finally{loading=false;sync();if(active&&!detector&&token!==session)loadAI(session);}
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
    active=true;demo=false;panel='home';$('welcome').hidden=true;status('Câmera ativa','Carregando IA…',true);sync();
    s.getVideoTracks()[0].addEventListener('ended',()=>{if(stream===s){stop();notice('Câmera desconectada. Inicie novamente.');}});
    loadAI(token);
  }catch(e){console.error(e);if(token===session){stop();notice(e.name==='NotAllowedError'?'Permissão negada. Autorize a câmera nas configurações do Chrome.':'Câmera indisponível. Feche outros aplicativos e tente novamente.',true);}}
  finally{requesting=false;$('demo').disabled=false;sync();$('start').disabled=false;$('start').firstChild.textContent='Ativar câmera e IA ';}
}
function stop(){
  session++;active=false;demo=false;dual=false;panel='home';resetTracking();pointer=null;
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.pause();video.srcObject=null;
  if(detector){detector.close();detector=null;} $('welcome').hidden=false;$('retry').hidden=true;status('Câmera desligada','IA inativa');setDrawer(false);$('notice').hidden=true;sync();
}
function enterDemo(){if(requesting||loading||active)return;demo=true;panel='home';count=0;$('welcome').hidden=true;status('Demonstração','IA inativa');sync();notice('Modo demonstração: toque nos botões. Não simula reconhecimento de mãos.');}
function switchMode(){dual=!dual;sync();if(dual&&innerHeight>innerWidth)notice('Gire o celular para a horizontal para usar os dois olhos.');}
function setDrawer(open){$('drawer').hidden=!open;$('settings').setAttribute('aria-expanded',String(open));}
async function fullscreen(){
  try{if(document.fullscreenElement){await document.exitFullscreen();return;}
    if(!document.documentElement.requestFullscreen)throw Error('Fullscreen indisponível');
    await document.documentElement.requestFullscreen();
    try{await screen.orientation?.lock?.('landscape');}catch{}
  }catch{notice('Tela cheia indisponível neste navegador. Gire o celular manualmente.');}
}
function setSettings(){ $('offset').value=settings.offset;$('offsetValue').value=settings.offset.toLocaleString('pt-BR')+'%';$('sensitivity').value=settings.threshold;$('sensitivityValue').value=settings.threshold.toLocaleString('pt-BR');$('bones').checked=settings.bones;$('mirror').checked=settings.mirror;$('quality').value=settings.quality;}
$('start').onclick=start;$('demo').onclick=enterDemo;$('stop').onclick=stop;$('mode').onclick=switchMode;$('full').onclick=fullscreen;$('settings').onclick=()=>setDrawer($('drawer').hidden);$('closeSettings').onclick=()=>setDrawer(false);
$('offset').oninput=e=>{settings.offset=+e.target.value;setSettings();};$('sensitivity').oninput=e=>{settings.threshold=+e.target.value;setSettings();};$('bones').onchange=e=>settings.bones=e.target.checked;$('mirror').onchange=e=>{settings.mirror=e.target.checked;resetTracking();};$('quality').onchange=e=>{settings.quality=+e.target.value;interval=1000/settings.quality;};
$('reset').onclick=()=>{Object.assign(settings,{offset:0,threshold:.27,bones:true,mirror:false,quality:20});interval=50;setSettings();};$('retry').onclick=()=>{if(active&&!detector)loadAI(session);};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(active||demo||loading||requesting))stop();});
window.addEventListener('pagehide',stop);
function resize(){const r=canvas.getBoundingClientRect();const scale=Math.min(devicePixelRatio||1,1.5,1600/Math.max(1,r.width),1000/Math.max(1,r.height));const w=Math.max(1,Math.round(r.width*scale)),h=Math.max(1,Math.round(r.height*scale));if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}layout={width:w,height:h,eye:dual?w/2:w};}
function round(x,y,w,h,r=10){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));}
function box(x,y,w,h,fill,stroke,r=10){round(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
function txt(value,x,y,size,color='#eaf7ff',align='left',bold=false){ctx.fillStyle=color;ctx.font=(bold?'700 ':'500 ')+size+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(value,x,y);}
function circle(x,y,r,color,fill=true){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);if(fill){ctx.fillStyle=color;ctx.fill();}else{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();}}
function sceneButtons(w,h){
  const s=Math.max(.45,Math.min(1.36,w/480,h/340)), pw=Math.min(w*.88,380*s),ph=192*s,x=(w-pw)/2,y=Math.max(32*s,(h-ph)/2-12*s);
  let b=[];
  const add=(id,label,x,y,w,h)=>b.push({id,label,x,y,w,h});
  if(panel==='home'){
    const gap=8*s,bw=(pw-32*s-2*gap)/3;
    ['Painel','Alvos','Ajustes'].forEach((l,i)=>add(['dashboard','game','config'][i],l,x+16*s+i*(bw+gap),y+80*s,bw,60*s));
  }else if(panel==='dashboard'){
    add('increment','+ 1',x+16*s,y+110*s,pw-32*s,48*s);add('home','Voltar',x+16*s,y+16*s,76*s,28*s);
  }else if(panel==='config'){
    const bw=(pw-42*s)/2;
    add('bones','Pontos '+(settings.bones?'ON':'OFF'),x+16*s,y+65*s,bw,40*s);add('mode',dual?'Normal':'Óculos',x+26*s+bw,y+65*s,bw,40*s);
    add('offsetMinus','Separar −',x+16*s,y+115*s,bw,38*s);add('offsetPlus','Separar +',x+26*s+bw,y+115*s,bw,38*s);add('home','Voltar',x+16*s,y+16*s,76*s,28*s);
  }else if(panel==='game'){
    const [tx,ty]=targets[target%targets.length],d=64*s;add('target','ALVO',w*tx-d/2,h*ty-d/2,d,d);add('home','Voltar',w*.5-46*s,35*s,92*s,32*s);
  }
  return {b,s,pw,ph,x,y};
}
function action(id){
  const now=performance.now();if(now-lastAction<230)return;lastAction=now;
  if(id==='dashboard'||id==='game'||id==='home'||id==='config')panel=id;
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
      txt('INTERFACE EXPERIMENTAL',x+pw/2,y+160*s,f(10),'#8fb2c8','center');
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
  const cursors=tracks.map(t=>mapPoint(t.cursor,rect,settings.mirror));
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
  ctx.fillStyle='#050a12';ctx.fillRect(-shift,0,w,h);
  const r=cameraRect(w,h,video.videoWidth||1280,video.videoHeight||720);
  if(active&&video.readyState>=2){ctx.save();if(settings.mirror){ctx.translate(w,0);ctx.scale(-1,1);}ctx.drawImage(video,r.x,r.y,r.w,r.h);ctx.restore();}
  else{
    const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#102539');g.addColorStop(1,'#060f1b');ctx.fillStyle=g;ctx.fillRect(-Math.abs(shift),0,w+2*Math.abs(shift),h);
    ctx.strokeStyle='#4692bb18';ctx.lineWidth=1;for(let i=0;i<w;i+=36){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,h);ctx.stroke();}for(let j=0;j<h;j+=36){ctx.beginPath();ctx.moveTo(0,j);ctx.lineTo(w,j);ctx.stroke();}
  }
  if(active||demo){
    const sc=sceneButtons(w,h);drawUI(w,h,sc,now);
    for(const t of tracks){
      const p=t.points.map(p=>mapPoint(p,r,settings.mirror));
      if(settings.bones){ctx.strokeStyle=t.pinched?'#6df9c0':'#67d6ff';ctx.lineWidth=Math.max(1,w/420);for(const [i,j] of LINKS){ctx.beginPath();ctx.moveTo(p[i].x,p[i].y);ctx.lineTo(p[j].x,p[j].y);ctx.stroke();}for(const q of p)circle(q.x,q.y,Math.max(1.5,w/230),'#c8f7ff');}
      const c=mapPoint(t.cursor,r,settings.mirror),radius=Math.max(7,w/56);circle(c.x,c.y,radius,t.pinched?'#5effb4':'#78d9ff',false);circle(c.x,c.y,3,t.pinched?'#5effb4':'#e4faff');
    }
  }
  ctx.restore();
}
function infer(now,w,h){
  if(!active||!detector||video.readyState<2||video.currentTime===lastVideo||now-lastInfer<interval)return;
  lastVideo=video.currentTime;lastInfer=now;
  try{
    const res=detector.detectForVideo(video,now);inferCount++;
    const old=tracks, used=new Set();const r=cameraRect(w,h,video.videoWidth,video.videoHeight);
    const next=[];
    // Wrist proximity matches tracks across frames rather than relying on result order.
    for(const points of res.landmarks||[]){
      let prev=null,best=.20;
      for(const t of old){if(used.has(t.id))continue;const d=Math.hypot(t.points[0].x-points[0].x,t.points[0].y-points[0].y);if(d<best){best=d;prev=t;}}
      if(prev)used.add(prev.id);
      const ratio=pinchRatio(points,video.videoWidth,video.videoHeight),pinched=nextPinch(prev?.pinched||false,ratio,settings.threshold);
      const c={x:(points[4].x+points[8].x)/2,y:(points[4].y+points[8].y)/2};
      const cursor=prev?{x:prev.cursor.x*.35+c.x*.65,y:prev.cursor.y*.35+c.y*.65}:c;
      const t={id:prev?.id||++serial,points,cursor,pinched};
      // A newly seen closed hand cannot click; release it, then pinch.
      if(prev&&!prev.pinched&&pinched&&$('drawer').hidden){
        const q=mapPoint(cursor,r,settings.mirror);const b=hitTest(sceneButtons(w,h).b,q.x,q.y);if(b)action(b.id);
      }
      next.push(t);
    }
    tracks=next;
  }catch(e){console.error(e);detector.close();detector=null;resetTracking();$('aiStatus').textContent='IA interrompida';$('retry').hidden=false;notice('Erro no rastreamento. Recarregue a IA nos ajustes.',true);}
}
function touchPos(e){const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height,w=layout.eye,eye=dual&&x>=w?1:0,shift=dual?(eye===0?-1:1)*w*settings.offset/100:0;return {x:x-eye*w-shift,y};}
canvas.addEventListener('pointermove',e=>{pointer=touchPos(e);});
canvas.addEventListener('pointerleave',()=>pointer=null);
canvas.addEventListener('pointerdown',e=>{if(!(active||demo)||!$('drawer').hidden)return;const p=touchPos(e);const b=hitTest(sceneButtons(layout.eye,layout.height).b,p.x,p.y);if(b)action(b.id);});
function frame(now){
  resize();const {width:w,height:h,eye}=layout;
  infer(now,eye,h);const we=dual?w/2:w, shift=dual?we*settings.offset/100:0;
  drawEye(0,we,h,-shift,now);if(dual){drawEye(we,we,h,shift,now);ctx.fillStyle='#02050a';ctx.fillRect(we-2,0,4,h);}
  renderCount++;
  if(now-lastStat>=1000){const seconds=(now-lastStat)/1000;fps=Math.round(renderCount/seconds);hz=Math.round(inferCount/seconds);$('fps').textContent=fps+' FPS';$('rate').textContent='IA '+hz+' Hz';$('tracking').textContent=tracks.length+(tracks.length===1?' mão':' mãos');lastStat=now;renderCount=0;inferCount=0;}
  requestAnimationFrame(frame);
}
setSettings();sync();requestAnimationFrame(frame);
