// Classic worker so MediaPipe's WASM loader can use importScripts if needed.
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
let detector=null;
self.onmessage=async ({data})=>{
  if(data.type==='init'){
    try{
      const {FilesetResolver,HandLandmarker}=await import(CDN+'/vision_bundle.mjs');
      const files=await FilesetResolver.forVisionTasks(CDN+'/wasm');
      const opts={runningMode:'VIDEO',numHands:data.numHands===1?1:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5};
      let backend='GPU';
      try{detector=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'GPU'}});}
      catch(e){backend='CPU';detector=await HandLandmarker.createFromOptions(files,{...opts,baseOptions:{modelAssetPath:MODEL,delegate:'CPU'}});}
      self.postMessage({type:'ready',backend});
    }catch(e){self.postMessage({type:'error',message:String(e?.message||e)});}
  } else if(data.type==='frame'){
    const bitmap=data.bitmap;
    try{
      if(!detector)throw Error('IA ainda não inicializada');
      const t=performance.now(),result=detector.detectForVideo(bitmap,data.timestamp);
      self.postMessage({type:'result',landmarks:result.landmarks||[],duration:performance.now()-t,timestamp:data.timestamp});
    }catch(e){self.postMessage({type:'error',message:String(e?.message||e)});}
    finally{bitmap?.close();}
  }
};
