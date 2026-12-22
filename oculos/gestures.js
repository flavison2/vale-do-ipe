// Coordenadas normalizadas da câmera; a distância considera sua proporção.
export function pinchRatio(points, width, height) {
  const d=(a,b)=>Math.hypot((points[a].x-points[b].x)*width,(points[a].y-points[b].y)*height);
  return d(4,8)/Math.max(1,d(0,9),d(5,17));
}
export function nextPinch(previous, ratio, threshold) {
  return previous ? ratio < threshold*1.38 : ratio < threshold;
}
export function cameraRect(w,h,vw,vh,shift=0) {
  const scale=Math.max(w/vw,h/vh);
  const dw=vw*scale,dh=vh*scale;
  return {x:(w-dw)/2+shift,y:(h-dh)/2,w:dw,h:dh};
}
export function mapPoint(p,rect,mirror=false) {
  return {x:rect.x+(mirror?1-p.x:p.x)*rect.w,y:rect.y+p.y*rect.h};
}
export function hitTest(buttons,x,y) {
  return buttons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
}
