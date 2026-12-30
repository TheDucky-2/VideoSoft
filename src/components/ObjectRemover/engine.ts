import { textureInpaint } from "./inpaint";
// Local, conservative mask generation and content-aware reconstruction.
export type Mark = {
  x: number;
  y: number;
  r: number;
  id: number;
  score: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  // Triples: row, inclusive start x, inclusive end x. Never mask a whole circle.
  spans: number[];
};
export type Stroke = {
  points: number[][];
  radius: number;
  frame: number;
  keep: boolean;
};
export type Reference = { t: number; image: ImageData; marks: Mark[]; strokes?: Stroke[] };

export function detect(
  im: ImageData,
  previous: Mark[],
  next: () => number,
): Mark[] {
  const { width: w, height: h, data: d } = im,
    n = w * h,
    hits: Mark[] = [];
  const light = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const used = new Uint8Array(n),
    q = new Int32Array(n);
  const maxSize = Math.max(10, Math.min(96, Math.round(Math.min(w, h) * 0.11)));
  for (let i = 0; i < n; i++) {
    if (used[i] || light(i) < 222) continue;
    let l = w,
      t = h,
      b = 0,
      r = 0,
      peak = 0,
      count = 1;
    q[0] = i;
    used[i] = 1;
    for (let j = 0; j < count; j++) {
      const a = q[j],
        x = a % w,
        y = (a / w) | 0;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      peak = Math.max(peak, light(a));
      // Include diagonal star arms and stop only at a real brightness boundary.
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const k = yy * w + xx;
          if (!used[k] && light(k) >= 189) {
            used[k] = 1;
            q[count++] = k;
          }
        }
    }
    const bw = r - l + 1,
      bh = b - t + 1,
      size = Math.max(bw, bh);
    if (
      size > maxSize ||
      size < 4 ||
      count < 5 ||
      Math.min(bw, bh) < size * 0.38
    )
      continue;
    const x = (l + r) / 2,
      y = (t + b) / 2,
      rad = size * 0.72 + 2;
    let bg = 0,
      samples = 0;
    for (let a = 0; a < 16; a++) {
      const xx = Math.round(x + rad * Math.cos((a * Math.PI) / 8)),
        yy = Math.round(y + rad * Math.sin((a * Math.PI) / 8));
      if (xx >= 0 && xx < w && yy >= 0 && yy < h) {
        bg += light(yy * w + xx);
        samples++;
      }
    }
    if (!samples) continue;
    bg /= samples;
    const contrast = peak - bg,
      density = count / (bw * bh);
    if (contrast < 42) continue;
    // A typical star has spokes but empty corners. Round highlights and filled rectangles
    // remain optional low-confidence candidates, never automatic at the safe default.
    const shape = density < 0.54 ? 45 : density < 0.65 ? 28 : 0;
    const score = Math.min(99, Math.round(contrast * 0.25 + shape));
    if (score < 20) continue;
    const bitmap = new Uint8Array(bw * bh);
    for (let k = 0; k < count; k++) {
      const p = q[k];
      bitmap[(((p / w) | 0) - t) * bw + (p % w) - l] = 1;
    }
    const spans: number[] = [];
    for (let yy = 0; yy < bh; yy++) {
      for (let xx = 0; xx < bw;) {
        if (!bitmap[yy * bw + xx]) {
          xx++;
          continue;
        }
        const start = xx;
        while (xx < bw && bitmap[yy * bw + xx]) xx++;
        spans.push(t + yy, l + start, l + xx - 1);
      }
    }
    const match = previous
      .filter(
        (p) =>
          !hits.some((m) => m.id === p.id) &&
          Math.hypot(p.x - x, p.y - y) < Math.max(6, rad) &&
          Math.abs(p.r - rad) < Math.max(5, rad * 0.7),
      )
      .sort(
        (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
      )[0];
    hits.push({
      x,
      y,
      r: rad,
      id: match?.id ?? next(),
      score,
      left: l,
      top: t,
      right: r,
      bottom: b,
      spans,
    });
    if (hits.length >= 150) break;
  }
  return hits;
}
export function contains(mark: Mark, x: number, y: number) {
  for (let i = 0; i < mark.spans.length; i += 3)
    if (
      Math.abs(mark.spans[i] - y) <= 2 &&
      x >= mark.spans[i + 1] - 2 &&
      x <= mark.spans[i + 2] + 2
    )
      return true;
  return false;
}

// Compact reference samples are held in RAM; score the surrounding scene before
// borrowing anything. The actual repair is always restricted to the mask.
function repairFromReference(
  im: ImageData,
  mask: Uint8Array,
  pending: Uint8Array,
  hit: Mark,
  refs: Reference[],
  time: number,
) {
  const { width: w, height: h, data: d } = im;
  const l = Math.max(0, hit.left - 1),
    r = Math.min(w - 1, hit.right + 1),
    t = Math.max(0, hit.top - 1),
    b = Math.min(h - 1, hit.bottom + 1);
  const ring: number[] = [];
  const pad = 3;
  for (let yy = Math.max(0, t - pad); yy <= Math.min(h - 1, b + pad); yy += 2)
    for (let xx = Math.max(0, l - pad); xx <= Math.min(w - 1, r + pad); xx += 2)
      if ((xx < l || xx > r || yy < t || yy > b) && !mask[yy * w + xx])
        ring.push(yy * w + xx);
  if (ring.length < 12) return;
  let best: Reference | undefined,
    dxBest = 0,
    dyBest = 0,
    errBest = 13;
  const nearby = refs
    .filter(
      (ref) =>
        Math.abs(ref.t - time) > 0.001 &&
        ref.image.width === w &&
        ref.image.height === h,
    )
    .sort((a, b) => Math.abs(a.t - time) - Math.abs(b.t - time))
    .slice(0, 10);
  for (const ref of nearby) {
    const rd = ref.image.data;
    // Prefer exact alignment, then modest translation for small camera/subject motion.
    for (const dy of [0, -2, 2, -4, 4])
      for (const dx of [0, -2, 2, -4, 4]) {
        if (
          l + dx - pad < 0 ||
          r + dx + pad >= w ||
          t + dy - pad < 0 ||
          b + dy + pad >= h
        )
          continue;
        if (
          ref.marks.some(
            (m) =>
              m.left - 2 <= r + dx &&
              m.right + 2 >= l + dx &&
              m.top - 2 <= b + dy &&
              m.bottom + 2 >= t + dy,
          )
        )
          continue;
        let err = 0;
        for (const p of ring) {
          const j = (p + dy * w + dx) * 4,
            k = p * 4;
          err +=
            Math.abs(d[k] - rd[j]) +
            Math.abs(d[k + 1] - rd[j + 1]) +
            Math.abs(d[k + 2] - rd[j + 2]);
        }
        const score =
          err / (ring.length * 3) +
          0.25 * (Math.abs(dx) + Math.abs(dy)) +
          0.25 * Math.abs(ref.t - time);
        if (score >= errBest) continue;
        // Reject donors that appear to contain the same bright object.
        let difference = 0,
          num = 0;
        for (let i = 0; i < hit.spans.length; i += 3)
          for (let xx = hit.spans[i + 1]; xx <= hit.spans[i + 2]; xx++) {
            const p = hit.spans[i] * w + xx,
              k = p * 4,
              j = (p + dy * w + dx) * 4;
            difference +=
              Math.abs(d[k] - rd[j]) +
              Math.abs(d[k + 1] - rd[j + 1]) +
              Math.abs(d[k + 2] - rd[j + 2]);
            num += 3;
          }
        if (!num || difference / num < 22) continue;
        best = ref;
        errBest = score;
        dxBest = dx;
        dyBest = dy;
      }
    if (errBest < 1.5) break;
  }
  if (!best) return;
  const rd = best.image.data;
  // Only this hit's mask and its one-pixel halo; never borrow across another
  // automatic hit or a protection brush.
  for (let k = 0; k < hit.spans.length; k += 3) {
    for (
      let yy = Math.max(0, hit.spans[k] - 1);
      yy <= Math.min(h - 1, hit.spans[k] + 1);
      yy++
    )
      for (
        let xx = Math.max(0, hit.spans[k + 1] - 1);
        xx <= Math.min(w - 1, hit.spans[k + 2] + 1);
        xx++
      ) {
        const p = yy * w + xx;
        if (!pending[p]) continue;
        const j = (p + dyBest * w + dxBest) * 4;
        for (let ch = 0; ch < 3; ch++) d[p * 4 + ch] = rd[j + ch];
        pending[p] = 0;
      }
  }
}

// Match a surrounding ring against clean, translated reference patches.
function recoverTracked(im: ImageData, pending: Uint8Array, refs: Reference[], time: number) {
  const {width:w,height:h,data:d}=im;
  let l=w,r=-1,t=h,b=-1;
  for(let p=0;p<pending.length;p++)if(pending[p]){const x=p%w,y=Math.floor(p/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
  if(r<0 || (r-l+1)*(b-t+1)>w*h*.25)return;
  const ring:number[]=[];const step=Math.max(2,Math.floor(Math.max(r-l,b-t)/20));
  for(let y=Math.max(0,t-8);y<=Math.min(h-1,b+8);y+=step)for(let x=Math.max(0,l-8);x<=Math.min(w-1,r+8);x+=step)if((x<l||x>r||y<t||y>b)&&!pending[y*w+x])ring.push(y*w+x);
  if(ring.length<12)return;
  let best=10, donor:Reference|undefined, bx=0,by=0;
  for(const ref of refs.filter(a=>a.strokes!==undefined&&Math.abs(a.t-time)>.001&&a.image.width===w&&a.image.height===h).sort((a,b)=>Math.abs(a.t-time)-Math.abs(b.t-time)).slice(0,12)){
    const rd=ref.image.data;
    function candidate(dx:number,dy:number){
      if(l+dx<8||r+dx>=w-8||t+dy<8||b+dy>=h-8)return;
      if(ref.marks.some(m=>m.left-2<=r+dx&&m.right+2>=l+dx&&m.top-2<=b+dy&&m.bottom+2>=t+dy))return;
      if(ref.strokes!.some(s=>!s.keep&&s.points.length&&Math.min(...s.points.map(p=>p[0]))-s.radius<=r+dx&&Math.max(...s.points.map(p=>p[0]))+s.radius>=l+dx&&Math.min(...s.points.map(p=>p[1]))-s.radius<=b+dy&&Math.max(...s.points.map(p=>p[1]))+s.radius>=t+dy))return;
      let e=0;for(const p of ring){const j=(p+dy*w+dx)*4,k=p*4;for(let c=0;c<3;c++)e+=Math.abs(d[k+c]-rd[j+c]);}e=e/(ring.length*3)+.04*Math.hypot(dx,dy)+.15*Math.abs(ref.t-time);if(e<best){best=e;donor=ref;bx=dx;by=dy;}
    }
    for(let dy=-24;dy<=24;dy+=4)for(let dx=-24;dx<=24;dx+=4)candidate(dx,dy);
    if(donor===ref){const x=bx,y=by;for(let dy=y-3;dy<=y+3;dy++)for(let dx=x-3;dx<=x+3;dx++)candidate(dx,dy);}
  }
  if(!donor)return;const rd=donor.image.data;
  for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){const p=y*w+x;if(!pending[p])continue;const j=(p+by*w+bx)*4;for(let c=0;c<3;c++)d[p*4+c]=rd[j+c];pending[p]=0;}
}

export function render(
  c: HTMLCanvasElement,
  hits: Mark[],
  strokes: Stroke[],
  view: string,
  refs: Reference[] = [],
  time = 0,
) {
  if (view === "Original" || (!hits.length && !strokes.length)) return;
  const w = c.width,
    h = c.height,
    ctx = c.getContext("2d")!,
    maskCanvas = document.createElement("canvas");
  maskCanvas.width = w;
  maskCanvas.height = h;
  const m = maskCanvas.getContext("2d", { willReadFrequently: true })!;
  m.fillStyle = m.strokeStyle = "#ff4769";
  m.lineCap = m.lineJoin = "round";
  for (const hit of hits)
    for (let k = 0; k < hit.spans.length; k += 3) {
      const [y, x1, x2] = hit.spans.slice(k, k + 3);
      m.fillRect(x1 - 1, y - 1, x2 - x1 + 3, 3);
    }
  // Limit aggregate automatic footprint, while still letting users explicitly
  // brush larger regions. At most 3% automatic coverage per frame.
  const auto = m.getImageData(0, 0, w, h).data;
  let count = 0;
  for (let p = 3; p < auto.length; p += 4) if (auto[p]) count++;
  const safeAuto = count <= w * h * 0.03;
  if (!safeAuto) m.clearRect(0, 0, w, h);
  for (const s of strokes) {
    if (!s.points.length) continue;
    m.globalCompositeOperation = s.keep ? "destination-out" : "source-over";
    m.lineWidth = s.radius * 2;
    m.beginPath();
    const [x, y] = s.points[0];
    m.moveTo(x, y);
    m.lineTo(x + 0.01, y);
    for (const [a, b] of s.points) m.lineTo(a, b);
    m.stroke();
  }
  if (view === "Mask") {
    ctx.globalAlpha = 0.54;
    ctx.drawImage(maskCanvas, 0, 0);
    ctx.globalAlpha = 1;
    return;
  }
  const bytes = m.getImageData(0, 0, w, h).data,
    mask = new Uint8Array(w * h);
  let num = 0;
  for (let i = 0; i < mask.length; i++)
    if (bytes[i * 4 + 3] > 127) {
      mask[i] = 1;
      num++;
    }
  if (!num || num === mask.length) return;
  const im = ctx.getImageData(0, 0, w, h),
    pending = mask.slice();
  if (safeAuto && refs.length)
    for (const hit of hits)
      repairFromReference(im, mask, pending, hit, refs, time);
  if (strokes.some(s=>!s.keep)) recoverTracked(im, pending, refs, time);
  if (pending.some((value) => value !== 0)) textureInpaint(im, pending, mask);
  ctx.putImageData(im, 0, 0);
}
