// PC monitor: same-origin HTTPS; authorization tokens live only in memory.
export function fitScreen(x,y,w,h,iw,ih){
  const scale=Math.min(w/iw,h/ih),dw=iw*scale,dh=ih*scale;
  return {x:x+(w-dw)/2,y:y+(h-dh)/2,w:dw,h:dh};
}
export function screenPoint(p,rect){
  if(!rect||p.x<rect.x||p.x>rect.x+rect.w||p.y<rect.y||p.y>rect.y+rect.h)return null;
  return {x:(p.x-rect.x)/rect.w,y:(p.y-rect.y)/rect.h};
}
export function isLocalServer(loc){
  if(!loc||loc.protocol!=='https:'||loc.port!=='8443')return false;
  const a=loc.hostname.split('.').map(Number);
  return a.length===4&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=255)&&(a[0]===10||a[0]===192&&a[1]===168||a[0]===172&&a[1]>=16&&a[1]<=31);
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export class PCLink{
  constructor(onChange=()=>{}){
    this.onChange=onChange;this.token=null;this.request=null;this.generation=0;
    this.bitmap=null;this.lastFrame=0;this.control=false;this.armed=false;this.visible=false;
    this.message='Desconectado';this.inputBusy=false;this.clickQueued=null;this.cursor=null;this.fps=0;
    this.lastStatus=0;this.lastInput=0;this.lastCount=0;this.frameCount=0;
  }
  get paired(){return !!this.token;}
  get fresh(){return !!this.bitmap&&performance.now()-this.lastFrame<1200;}
  changed(){this.onChange(this);}
  async api(path,body,token=this.token){
    if(!isLocalServer(globalThis.location))throw Error('Abra o endereço HTTPS mostrado no FGC Reality Server do PC (porta 8443).');
    const headers={};if(token)headers.Authorization='Bearer '+token;
    if(body!==undefined)headers['Content-Type']='application/json';
    const res=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),
      mode:'same-origin',referrerPolicy:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
    return res;
  }
  async pair(pin){
    if(this.paired||this.request)return;
    if(!/^\d{8}$/.test(pin)){this.message='Digite os oito números mostrados no PC.';this.changed();return;}
    const gen=++this.generation;this.request='starting';this.message='Enviando pedido…';this.changed();
    try{
      let res=await this.api('pair',{pin},null),data=await res.json();
      if(gen!==this.generation)return;if(!res.ok)throw Error(data.error||'Falha no pareamento.');
      this.request=data.request;this.message='Autorize este celular no programa do PC.';this.changed();
      const until=performance.now()+70000;
      while(gen===this.generation&&performance.now()<until){
        await wait(900);if(gen!==this.generation)return;
        res=await this.api('pair-status',{request:this.request},null);data=await res.json();if(gen!==this.generation)return;
        if(!res.ok)throw Error(data.error||'Pedido recusado.');
        if(data.status==='approved'&&data.token){
          this.request=null;this.token=data.token;this.control=false;this.armed=false;this.message='Conectado • somente visualização';
          this.lastCount=performance.now();this.frameCount=0;this.fps=0;this.changed();this.loop(gen);return;
        }
      }
      throw Error('Tempo de pareamento esgotado.');
    }catch(e){if(gen===this.generation){this.request=null;this.message=e.message||'Conexão indisponível.';this.changed();}}
  }
  clearFrame(){this.bitmap?.close?.();this.bitmap=null;this.lastFrame=0;this.cursor=null;}
  async disconnect(reason='Desconectado'){
    const token=this.token;++this.generation;this.token=null;this.request=null;this.control=false;this.armed=false;this.visible=false;
    this.inputBusy=false;this.clickQueued=null;this.clearFrame();this.message=reason;this.changed();
    if(token){try{await this.api('disconnect',{},token);}catch{}}
  }
  setVisible(visible){
    if(this.visible===visible)return;this.visible=visible;
    if(!visible){this.armed=false;this.clickQueued=null;this.cursor=null;this.clearFrame();this.changed();}
  }
  toggle(){
    if(this.armed){this.armed=false;this.clickQueued=null;this.message='Mouse pausado no celular.';}
    else if(this.control&&this.paired&&this.fresh&&this.visible){this.armed=true;this.message='Mouse ativo • F12 no PC cancela.';}
    else this.message='Autorize o mouse no PC e aguarde uma imagem atualizada.';
    this.changed();
  }
  async loop(gen){
    let errors=0;
    while(this.token&&gen===this.generation){
      try{
        const now=performance.now();
        if(now-this.lastStatus>1000){
          const res=await this.api('status');if(gen!==this.generation)return;
          if(res.status===401){this.disconnect('Sessão encerrada no PC.');return;}
          if(!res.ok)throw Error('Servidor indisponível.');
          const data=await res.json();if(gen!==this.generation)return;this.lastStatus=performance.now();
          this.control=data.control===true;if(!this.control)this.armed=false;
          if(data.captureError){this.armed=false;this.clearFrame();this.message=data.captureError;}
          else this.message=this.armed?'Mouse ativo • F12 no PC cancela.':this.control?'Mouse liberado no PC; ative no monitor.':'Conectado • somente visualização';
          this.serverFps=data.fps||8;this.changed();
        }
        if(this.visible){
          const res=await this.api('frame');if(gen!==this.generation)return;
          if(res.status===401){this.disconnect('Sessão encerrada.');return;}
          if(res.status===200){
            const blob=await res.blob(),bitmap=await createImageBitmap(blob);
            if(gen!==this.generation||!this.visible){bitmap.close();if(gen!==this.generation)return;}
            else {this.bitmap?.close?.();this.bitmap=bitmap;this.lastFrame=performance.now();this.frameCount++;
              if(this.lastFrame-this.lastCount>=1000){this.fps=Math.round(this.frameCount*1000/(this.lastFrame-this.lastCount));this.frameCount=0;this.lastCount=this.lastFrame;}}
          }else if(res.status!==204)throw Error('Falha na transmissão.');
          if(!this.fresh&&this.armed){this.armed=false;this.message='Vídeo atrasado: mouse pausado.';this.changed();}
        }
        errors=0;
      }catch(e){
        if(gen!==this.generation)return;
        this.armed=false;this.clickQueued=null;this.clearFrame();this.message='Conexão interrompida; mouse pausado.';this.changed();
        if(++errors>=3){this.disconnect('Conexão perdida. Pareie novamente.');return;}
        await wait(700);
      }
      await wait(this.visible?Math.max(65,1000/(this.serverFps||8)-25):400);
    }
  }
  send(p,kind='move'){
    if(!this.paired||!this.control||!this.armed||!this.visible||!this.fresh||!p)return;
    this.cursor=p;
    if(this.inputBusy){
      if(kind==='click')this.clickQueued={p,expires:performance.now()+250};
      return;
    }
    if(kind==='move'&&performance.now()-this.lastInput<50)return;
    this.inputBusy=true;this.lastInput=performance.now();const gen=this.generation;
    this.api('input',{kind,x:p.x,y:p.y}).then(res=>{
      if(gen!==this.generation)return;
      if(res.status===401){this.disconnect('Sessão encerrada.');return;}
      if(res.status===403){this.armed=false;this.clickQueued=null;this.message='Mouse pausado pelo servidor.';this.changed();}
      else if(!res.ok&&res.status!==429){this.armed=false;this.message='Falha no mouse; controle pausado.';this.changed();}
    }).catch(()=>{if(gen===this.generation){this.armed=false;this.clickQueued=null;this.message='Conexão interrompida; mouse pausado.';this.changed();}})
    .finally(()=>{if(gen!==this.generation)return;this.inputBusy=false;const q=this.clickQueued;this.clickQueued=null;
      if(q&&q.expires>performance.now())this.send(q.p,'click');});
  }
}
