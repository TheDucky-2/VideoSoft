/** Exemplar inpainting: copy actual texture samples, never average the hole.
 * Unknown pixels are filled from the boundary inward. Donors must be outside
 * the original mask. Unfillable pixels remain unchanged. */
export function textureInpaint(im: ImageData, pending: Uint8Array, forbidden: Uint8Array) {
 const {width:w,height:h,data:d}=im; const n=w*h;
 const stride=w+1, integral=new Uint32Array(stride*(h+1));
 for(let y=0;y<h;y++){let sum=0;for(let x=0;x<w;x++){sum+=forbidden[y*w+x];integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum;}}
 const clear=(x:number,y:number,r:number)=>x>=r&&y>=r&&x+r<w&&y+r<h&&integral[(y+r+1)*stride+x+r+1]-integral[(y-r)*stride+x+r+1]-integral[(y+r+1)*stride+x-r]+integral[(y-r)*stride+x-r]===0;
 const queue:number[]=[];const queued=new Uint8Array(n);
 function push(p:number){if(p>=0&&p<n&&pending[p]&&!queued[p]){queued[p]=1;queue.push(p);}}
 function neighbors(p:number){const x=p%w;return [x?p-1:-1,x<w-1?p+1:-1,p-w,p+w].filter(q=>q>=0&&q<n);}
 for(let p=0;p<n;p++)if(pending[p]&&neighbors(p).some(q=>!pending[q]))push(p);
 for(let head=0;head<queue.length;head++){
 const p=queue[head];if(!pending[p])continue;const x=p%w,y=Math.floor(p/w);
 const r=4; const known:number[][]=[];for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&xx<w&&yy>=0&&yy<h&&!pending[yy*w+xx])known.push([dx,dy,(yy*w+xx)*4]);}
 let best=Infinity,bx=-1,by=-1;
 function score(xx:number,yy:number){if(!clear(xx,yy,r))return;let e=0;for(const [dx,dy,k] of known){const j=((yy+dy)*w+xx+dx)*4; e+=Math.abs(d[k]-d[j])+Math.abs(d[k+1]-d[j+1])+Math.abs(d[k+2]-d[j+2]);}e=e/Math.max(1,known.length*3)+0.012*Math.hypot(xx-x,yy-y);if(e<best){best=e;bx=xx;by=yy;}}
 for(const range of [24,64,128]){const step=range===24?3:range===64?7:13;for(let yy=Math.max(r,y-range);yy<=Math.min(h-r-1,y+range);yy+=step)for(let xx=Math.max(r,x-range);xx<=Math.min(w-r-1,x+range);xx+=step)score(xx,yy);if(best<8)break;}
 if(bx<0){for(let yy=r;yy<h-r;yy+=Math.max(1,Math.floor(h/24)))for(let xx=r;xx<w-r;xx+=Math.max(1,Math.floor(w/24)))score(xx,yy);}
 if(bx<0)continue;const ox=bx,oy=by;for(let yy=oy-3;yy<=oy+3;yy++)for(let xx=ox-3;xx<=ox+3;xx++)score(xx,yy);
 // Copy a coherent patch rather than independently smoothing each pixel.
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;const q=yy*w+xx;if(!pending[q])continue;const j=((by+dy)*w+bx+dx)*4;for(let c=0;c<3;c++)d[q*4+c]=d[j+c];pending[q]=0;for(const a of neighbors(q))push(a);}
 }
 return pending.reduce((a,b)=>a+b,0);
}
