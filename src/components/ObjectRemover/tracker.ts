import type { Stroke } from "./engine";
type Pose = { x: number; y: number; scale: number };
type Sample = { x: number; y: number; color: number[]; weight: number };
export type TrackState = { anchor: Pose; pose: Pose; samples: Sample[]; width: number; height: number; strokes: Stroke[] };
function rgb(im: ImageData, x: number, y: number) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= im.width || y >= im.height) return null;
  const i = (y * im.width + x) * 4;
  return [im.data[i], im.data[i + 1], im.data[i + 2]];
}
export function initTracker(im: ImageData, strokes: Stroke[]): TrackState {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (const s of strokes) for (const [x,y] of s.points) {
    l = Math.min(l,x-s.radius); r = Math.max(r,x+s.radius);
    t = Math.min(t,y-s.radius); b = Math.max(b,y+s.radius);
  }
  if (!Number.isFinite(l)) throw Error("Brush the object first.");
  l = Math.max(0,l); t = Math.max(0,t); r = Math.min(im.width-1,r); b = Math.min(im.height-1,b);
  const width = Math.max(2,r-l), height = Math.max(2,b-t);
  const anchor = { x:(l+r)/2, y:(t+b)/2, scale:1 };
  const samples: Sample[] = [];
  // Include a narrow context ring to distinguish otherwise featureless objects.
  const pad = Math.max(2,Math.min(8,Math.max(width,height)*0.12));
  const dx = Math.max(1,(width+2*pad)/14), dy = Math.max(1,(height+2*pad)/14);
  for(let y=t-pad;y<=b+pad;y+=dy) for(let x=l-pad;x<=r+pad;x+=dx) {
    const color=rgb(im,x,y);
    if(color) samples.push({ x:x-anchor.x, y:y-anchor.y, color, weight: x>=l && x<=r && y>=t && y<=b ? 1 : 0.35 });
  }
  if(samples.length<8) throw Error("Selection is too small to track.");
  const ring=samples.filter(s=>s.weight<1);
  if(ring.length) {
    const background=[0,1,2].map(ch=>ring.reduce((a,s)=>a+s.color[ch],0)/ring.length);
    for(const sample of samples) if(sample.weight===1) {
      const contrast=sample.color.reduce((sum,v,ch)=>sum+Math.abs(v-background[ch]),0)/3;
      sample.weight=1+Math.min(4,contrast/22);
    }
  }
  return {anchor,pose:{...anchor},samples,width,height,strokes:strokes.map(s=>({...s,points:s.points.map(p=>[...p])}))};
}
export function trackFrame(state: TrackState, im: ImageData): {strokes: Stroke[]; confidence: number} | null {
  const previous=state.pose;
  const range=Math.min(64,Math.max(12,Math.round(Math.max(state.width,state.height)*0.55)));
  function error(x:number,y:number,scale:number) {
    let total=0, valid=0, weights=0;
    for(const s of state.samples) {
      const c=rgb(im,x+s.x*scale,y+s.y*scale);
      weights+=s.weight;
      if(!c){total+=180*s.weight;continue;}
      valid++;
      total+=(Math.abs(c[0]-s.color[0])+Math.abs(c[1]-s.color[1])+Math.abs(c[2]-s.color[2]))/3*s.weight;
    }
    return valid<state.samples.length*0.65 ? Infinity : total/weights;
  }
  let best={...previous}, score=Infinity, raw=Infinity;
  function consider(x:number,y:number,scale:number) {
    if(scale<0.55||scale>1.8||x<0||y<0||x>=im.width||y>=im.height)return;
    const e=error(x,y,scale);
    const penalized=e+0.045*Math.hypot(x-previous.x,y-previous.y)+3*Math.abs(scale-previous.scale);
    if(penalized<score) { score=penalized; raw=e; best={x,y,scale}; }
  }
  const step=Math.max(2,Math.round(range/8));
  consider(previous.x,previous.y,previous.scale);
  for(let y=-range;y<=range;y+=step) for(let x=-range;x<=range;x+=step) consider(previous.x+x,previous.y+y,previous.scale);
  const coarse={...best};
  for(let y=-step;y<=step;y++) for(let x=-step;x<=step;x++) for(const s of [0.94,1,1.06]) consider(coarse.x+x,coarse.y+y,coarse.scale*s);
  if(!Number.isFinite(raw)||raw>32) return null; // Stop rather than masking unrelated pixels.
  state.pose=best;
  return {confidence:Math.max(0,1-raw/32),strokes:state.strokes.map(s=>({
    ...s, radius:s.radius*best.scale, keep:false,
    points:s.points.map(([x,y])=>[best.x+(x-state.anchor.x)*best.scale,best.y+(y-state.anchor.y)*best.scale]),
  }))};
}
