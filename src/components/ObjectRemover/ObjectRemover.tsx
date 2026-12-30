import { useState, useRef, useEffect } from "react";
import {
  Input,
  BlobSource,
  ALL_FORMATS,
  CanvasSink,
  Conversion,
  Output,
  BufferTarget,
  WebMOutputFormat,
  Mp4OutputFormat,
} from "mediabunny";
import {
  detect,
  render,
  contains,
  type Mark,
  type Stroke,
  type Reference,
} from "./engine";
import { initTracker, trackFrame } from "./tracker";
import "./style.css";
type Props = {
  onVideo?: (f: File) => void;
  onFrame?: (f: {
    id: string;
    imageDataUrl: string;
    timestamp: number;
    label: string;
  }) => void;
  incoming?: File;
};
export function ObjectRemover({ onVideo, onFrame, incoming }: Props) {
  const display = useRef<HTMLCanvasElement>(null),
    raw = useRef(document.createElement("canvas")),
    media = useRef<Input | null>(null),
    sink = useRef<CanvasSink | null>(null),
    references = useRef<Reference[]>([]);
  const [frames, F] = useState<{ t: number; marks: Mark[] }[]>([]),
    [index, I] = useState(0),
    [busy, B] = useState(false),
    [message, M] = useState(
      "Choose an image or short video; brush a selected object to track it.",
    ),
    [mode, V] = useState("Mask"),
    [tool, T] = useState("Inspect"),
    [radius, R] = useState(10),
    [all, A] = useState(false),
    [sensitivity, S] = useState(33),
    [excluded, E] = useState<number[]>([]),
    [included, Q] = useState<number[]>([]),
    [edits, D] = useState<Stroke[]>([]),
    [result, U] = useState<File>(),
    [seed, setSeed] = useState<Stroke[]>([]),
    [tracked, setTracked] = useState<Record<number, Stroke[]>>({}),
    [autoDetect, setAutoDetect] = useState(true),
    [saveImmediately, setSaveImmediately] = useState(true),
    [scanSparkles, setScanSparkles] = useState(false),
    [format, setFormat] = useState<"webm"|"mp4">("webm"),
    [baseName, setBaseName] = useState("video");
  const active = useRef<Stroke | null>(null),
    serial = useRef(0);
  function copy(source: HTMLCanvasElement | OffscreenCanvas | ImageBitmap) {
    const c = raw.current;
    c.width = source.width;
    c.height = source.height;
    c.getContext("2d", { willReadFrequently: true })!.drawImage(source, 0, 0);
  }
  async function load(file: File) {
    B(true);
    setBaseName(file.name.replace(/\.[^.]+$/, "") || "video");
    setAutoDetect(scanSparkles);
    M("Reading video frames…");
    F([]);
    I(0);
    D([]);
    setSeed([]);
    setTracked({});
    E([]);
    Q([]);
    references.current = [];
    U(undefined);
    V("Mask");
    T("Inspect");
    media.current?.dispose();
    media.current = null;
    sink.current = null;
    try {
      const list: typeof frames = [];
      let id = 0;
      let referenceInterval = Infinity;
      let nextReference = 0;
      function scan(t: number, video = false) {
        const c = raw.current;
        const needsReference=video && t >= nextReference && references.current.length < 22;
        const image = scanSparkles || needsReference ? c.getContext("2d")!.getImageData(0, 0, c.width, c.height) : undefined;
        const found = scanSparkles ? detect(image!, list.at(-1)?.marks ?? [], () => ++id) : [];
        list.push({ t, marks: found });
        if (video && t >= nextReference && references.current.length < 22) {
          references.current.push({ t, image: image!, marks: found });
          nextReference = t + referenceInterval;
        }
      }
      if (file.type.startsWith("image/")) {
        const img = await createImageBitmap(file);
        copy(img);
        img.close();
        scan(0);
      } else {
        const input = (media.current = new Input({
          source: new BlobSource(file),
          formats: ALL_FORMATS,
        }));
        const track = await input.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode()))
          throw Error("Unsupported video codec. Try another MP4 or WebM.");
        const reader = (sink.current = new CanvasSink(track, { poolSize: 2 }));
        const duration = await track.computeDuration();
        for await (const frame of reader.canvases()) {
          copy(frame.canvas);
          if (!list.length) {
            // At most ~96 MiB of reference pixels, without buffering every full-HD frame.
            const slots = Math.max(
              1,
              Math.min(
                22,
                Math.floor(
                  (96 * 1024 * 1024) /
                    (raw.current.width * raw.current.height * 4),
                ),
              ),
            );
            referenceInterval = slots > 1 ? duration / (slots - 1) : Infinity;
            nextReference = frame.timestamp;
          }
          scan(frame.timestamp, true);
          if (list.length % 5 === 0) {
            M("Scanned " + list.length + " frames");
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (!list.length) throw Error("No video frames found.");
        copy((await reader.getCanvas(list[0].t + 0.00001))!.canvas);
      }
      F(list);
      M(
        list.length +
          " frames scanned • " +
          id +
          " possible artifact tracks. Review before export.",
      );
    } catch (e) {
      M(String(e));
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (incoming) void load(incoming);
  }, [incoming]);
  useEffect(() => () => media.current?.dispose(), []);
  const selected = (p: Mark) =>
    !excluded.includes(p.id) &&
    (included.includes(p.id) || p.score >= 100 - sensitivity);
  const marks = (i: number) => {
    if (!autoDetect) return [];
    const candidates = (frames[i]?.marks ?? [])
      .filter(selected)
      .sort((a, b) => b.score - a.score);
    // Conservative aggregate mask budget. Shape masks overlap less than circles.
    const budget = raw.current.width * raw.current.height * 0.025;
    let area = 0;
    return candidates.filter((p) => {
      let footprint = 0;
      for (let k = 0; k < p.spans.length; k += 3)
        footprint += (p.spans[k + 2] - p.spans[k + 1] + 3) * 3;
      if (area + footprint > budget && area > 0) return false;
      area += footprint;
      return true;
    });
  };
  function toggle(p: Mark) {
    if (selected(p)) {
      E((prev) => [...prev, p.id]);
      Q((prev) => prev.filter((id) => id !== p.id));
    } else {
      E((prev) => prev.filter((id) => id !== p.id));
      Q((prev) => [...prev, p.id]);
    }
  }
  function maskedReferences() {
    return references.current.map(ref=>{
      const i=frames.findIndex(f=>Math.abs(f.t-ref.t)<.0001);
      // Only use tracked donors where tracking has actually established a mask.
      return {...ref, strokes: i>=0 && tracked[i] ? [...tracked[i],...edits.filter(s=>s.frame===i||s.frame<0)] : undefined};
    });
  }
  function paint(c: HTMLCanvasElement, i: number, v: string) {
    const src = raw.current;
    c.width = src.width;
    c.height = src.height;
    c.getContext("2d")!.drawImage(src, 0, 0);
    render(
      c,
      marks(i),
      [...(tracked[i] ?? []), ...seed.filter(s => s.frame === i), ...edits.filter((s) => s.frame === i || s.frame < 0)],
      v,
      maskedReferences(),
      frames[i]?.t ?? 0,
    );
  }
  useEffect(() => {
    if (frames.length) paint(display.current!, index, mode);
  }, [frames, index, mode, edits, excluded, included, sensitivity, tracked, seed, autoDetect]);
  useEffect(() => {
    U(undefined);
  }, [edits, excluded, included, sensitivity, tracked, seed, autoDetect]);
  async function go(i: number) {
    const n = ++serial.current;
    try {
      const f = await sink.current?.getCanvas(frames[i].t + 0.00001);
      if (n === serial.current && f) {
        copy(f.canvas);
        I(i);
      }
    } catch (e) {
      M(String(e));
    }
  }
  async function trackSelection() {
    if (!sink.current || !seed.length || !frames.length) return;
    const start = index;
    const selectedSeed = seed.filter(s => s.frame === start);
    if (!selectedSeed.length) return;
    const reader = sink.current;
    B(true);
    M("Tracking selected object…");
    const canvas = document.createElement("canvas");
    canvas.width = raw.current.width; canvas.height = raw.current.height;
    const ctx = canvas.getContext("2d", {willReadFrequently:true})!;
    const source = raw.current.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height);
    const next: Record<number,Stroke[]> = {[start]: selectedSeed};
    let stopped = 0;
    try {
      // Two passes from the same original selection; do not accumulate drift
      // by using a progressively contaminated template.
      for (const direction of [1,-1]) {
        const state = initTracker(source, selectedSeed);
        for(let i=start+direction;i>=0&&i<frames.length;i+=direction) {
          const frame = await reader.getCanvas(frames[i].t + 0.00001);
          if(!frame) {stopped++;break;}
          ctx.drawImage(frame.canvas,0,0);
          const match = trackFrame(state,ctx.getImageData(0,0,canvas.width,canvas.height));
          if(!match) { stopped++; break; }
          next[i] = match.strokes.map(s=>({...s,frame:i}));
          if(Object.keys(next).length%4===0){
            M("Tracking: " + Object.keys(next).length + " / " + frames.length + " frames");
            await new Promise(r=>setTimeout(r,0));
          }
        }
      }
      setTracked(prev=>{
        const merged = {...prev};
        for (const [i, strokes] of Object.entries(next)) merged[Number(i)] = [...(prev[Number(i)]??[]),...strokes];
        return merged;
      });
      setSeed([]);
      T("Inspect");
      M("Tracked " + Object.keys(next).length + " / " + frames.length + " frames." + (stopped ? " Object match was lost; untracked frames remain unchanged. Re-select where needed." : " Review the mask, then save the video."));
    } catch(e) {M(String(e));}
    finally {B(false);}
  }
  function clean() {
    const c = document.createElement("canvas");
    paint(c, index, "Clean");
    return c;
  }
  async function exportClip() {
    B(true);
    M("Encoding " + format.toUpperCase() + "…");
    try {
      const target = new BufferTarget(),
        output = new Output({ format: format === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
      const c = document.createElement("canvas");
      const job = await Conversion.init({
        input: media.current!,
        output,
        video: {
          codec: format === "mp4" ? "avc" : "vp9",
          bitrate: 6000000,
          process(sample) {
            c.width = sample.displayWidth;
            c.height = sample.displayHeight;
            sample.draw(c.getContext("2d")!, 0, 0);
            let lo=0, hi=frames.length-1;
            while(lo<hi){const m=(lo+hi)>>1;if(frames[m].t<sample.timestamp)lo=m+1;else hi=m;}
            const i=lo>0 && Math.abs(frames[lo-1].t-sample.timestamp)<Math.abs(frames[lo].t-sample.timestamp)?lo-1:lo;
            render(
              c,
              marks(i),
              [...(tracked[i] ?? []), ...seed.filter(s => s.frame === i), ...edits.filter((s) => s.frame === i || s.frame < 0)],
              "Clean",
              maskedReferences(),
              sample.timestamp,
            );
            return c;
          },
        },
      });
      if (
        !job.isValid ||
        job.discardedTracks.some(
          (t) => t.track.type === "audio" || t.track.type === "video",
        )
      )
        throw Error(
          "Browser cannot encode all tracks in this format. Try WebM or a current Chrome browser.",
        );
      job.onProgress = (p) => M("Encoding " + Math.round(p * 100) + "%");
      await job.execute();
      const file = new File([target.buffer!], baseName + "-clean." + format, { type: "video/" + format });
      U(file);
      if (saveImmediately) save(file,file.name);
      M("Cleaned video ready — reconstruction baked into the video frames.");
    } catch (e) {
      M(String(e));
    } finally {
      B(false);
    }
  }
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      b = c.getBoundingClientRect();
    return [
      ((e.clientX - b.left) * c.width) / b.width,
      ((e.clientY - b.top) * c.height) / b.height,
    ];
  }
  return (
    <fieldset className="cleanup" disabled={busy}>
      <h2>Object Remover</h2>
      <label className="or-import-option"><input type="checkbox" checked={scanSparkles} onChange={e=>setScanSparkles(e.target.checked)}/> Scan for bright sparkles during import (optional)</label>
      <input
        type="file"
        accept="image/*,video/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
      <p role="status">{message}</p>
      <div hidden={!frames.length}>
        <div className="or-layout">
          <section>
            {["Original", "Mask", "Clean"].map((v) => (
              <button key={v} aria-pressed={v === mode} onClick={() => V(v)}>
                {v}
              </button>
            ))}
            <canvas
              ref={display}
              onPointerDown={(e) => {
                if (busy) return;
                const [x, y] = point(e);
                V("Mask");
                if (tool === "Inspect") {
                  const hit = frames[index].marks.find((p) =>
                    contains(p, x, y),
                  );
                  if (hit) toggle(hit);
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                const s = {
                  points: [[x, y]],
                  radius,
                  frame: tool === "Track" ? index : all ? -1 : index,
                  keep: tool === "Protect",
                };
                active.current = s;
                if (tool === "Track") setSeed(prev=>[...prev.filter(p=>p.frame===index),s]);
                else D([...edits, s]);
              }}
              onPointerMove={(e) => {
                const s = active.current;
                if (s) {
                  s.points.push(point(e));
                  if (tool === "Track") setSeed(prev=>[...prev]); else D((prev) => [...prev]);
                }
              }}
              onPointerUp={() => (active.current = null)}
              onPointerCancel={() => (active.current = null)}
              onLostPointerCapture={() => (active.current = null)}
            />
            {frames.length > 1 && (
              <>
                <input
                  aria-label="Frame"
                  type="range"
                  min={0}
                  max={frames.length - 1}
                  value={index}
                  onChange={(e) => go(+e.target.value)}
                />
                <button disabled={!index} onClick={() => go(index - 1)}>
                  Previous
                </button>{" "}
                {index + 1} / {frames.length}{" "}
                <button
                  disabled={index >= frames.length - 1}
                  onClick={() => go(index + 1)}
                >
                  Next
                </button>
              </>
            )}
          </section>
          <aside>
            <h3>Automatic tracking</h3>
            {frames.length>1 ? <>
              <p>Brush the unwanted object on one frame, then track it through the clip. Pink shows the tracked removal mask.</p>
              <button aria-pressed={tool==="Track"} onClick={()=>{T("Track");V("Mask");setAutoDetect(false);setSeed([]);}}>Select object once</button>
              <button className="accent" disabled={!seed.some(s=>s.frame===index)} onClick={trackSelection}>Track object automatically</button>
              <p>{Object.keys(tracked).length} / {frames.length} frames with tracked masks.</p>
              <button disabled={!seed.some(s=>s.frame===index)} onClick={()=>{const selection=seed.filter(s=>s.frame===index);D(prev=>[...prev,...selection.map(s=>({...s,frame:-1}))]);setSeed([]);T("Inspect");M("Fixed mask applied at the same position across all frames.");}}>Apply at fixed position</button>
              <button disabled={!seed.length} onClick={()=>setSeed([])}>Clear selection</button>
              <button disabled={!Object.keys(tracked).length} onClick={()=>setTracked({})}>Clear tracked masks</button>
            </> : <p>Import a video to track moving objects.</p>}
            <h3>Automatic sparkle detection</h3>
            <label><input type="checkbox" checked={autoDetect} onChange={e=>setAutoDetect(e.target.checked)}/> Use detected sparkles in mask</label>
            <p>
              {marks(index).length} masked / {frames[index]?.marks.length ?? 0}{" "}
              candidates on this frame.
            </p>
            <p>
              Conservative detection keeps ordinary highlights and solid objects
              unselected where possible. Only the pink pixels are reconstructed.
              The automatic mask is capped to a small portion of each frame.
            </p>
            Sensitivity · {sensitivity}
            <input
              type="range"
              min="0"
              max="100"
              value={sensitivity}
              onChange={(e) => S(+e.target.value)}
            />
            <button
              onClick={() => {
                E([]);
                Q([]);
                S(33);
              }}
            >
              Reset safe selection
            </button>
            <button
              onClick={() =>
                E([...new Set(frames.flatMap((f) => f.marks.map((p) => p.id)))])
              }
            >
              Clear tracks
            </button>
            <div className="artifact-list" aria-label="Detected artifacts">
              {(frames[index]?.marks ?? []).map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    checked={selected(p)}
                    onChange={() => toggle(p)}
                  />{" "}
                  Region {p.id} · {p.score >= 67 ? "Likely sparkle" : "Review"}
                  {selected(p) && !marks(index).some((m) => m.id === p.id)
                    ? " · safety limit"
                    : ""}{" "}
                </label>
              ))}
            </div>
            <h3>Refine mask</h3>
            {["Inspect", "Remove", "Protect"].map((t) => (
              <button
                key={t}
                aria-pressed={tool === t}
                onClick={() => {
                  T(t);
                  V("Mask");
                }}
              >
                {t}
              </button>
            ))}
            <p>
              Inspect toggles a detected shape across its track. Brush only the
              unwanted pixels. Protect keeps the original pixels. Clean restores
              an automatic sparkle from matching background frames when
              available; other masks use texture-patch inpainting instead of blur. Large or hidden regions may not reconstruct accurately.
            </p>
            Brush radius · {radius}px
            <input
              type="range"
              min="1"
              max="150"
              value={radius}
              onChange={(e) => R(+e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => A(e.target.checked)}
              />{" "}
              Brush all frames
            </label>
            <button
              disabled={!edits.length}
              onClick={() => D(edits.slice(0, -1))}
            >
              Undo stroke
            </button>
            <hr />
            <button
              onClick={() => clean().toBlob((b) => b && save(b, "clean.png"))}
            >
              Save PNG
            </button>
            {onFrame && (
              <button
                onClick={() =>
                  onFrame({
                    id: crypto.randomUUID(),
                    imageDataUrl: clean().toDataURL(),
                    timestamp: frames[index].t,
                    label: "Clean frame " + (index + 1),
                  })
                }
              >
                Send to storyboard
              </button>
            )}
            {frames.length > 1 && (<label><input type="checkbox" checked={saveImmediately} onChange={e=>setSaveImmediately(e.target.checked)}/> Download automatically when finished</label>)}
            {frames.length > 1 && (
              <div><label>Output format <select value={format} onChange={e=>{setFormat(e.target.value as "webm"|"mp4");U(undefined);}}><option value="webm">WebM (recommended)</option><option value="mp4">MP4 (if supported)</option></select></label>
              <button className="accent" onClick={exportClip}>
                Reconstruct & save video
              </button></div>
            )}
            {result && (
              <>
                <button onClick={() => save(result, result.name)}>
                  Download cleaned video
                </button>
                {onVideo && (
                  <button onClick={() => onVideo(result)}>
                    Send to grader
                  </button>
                )}
              </>
            )}
          </aside>
        </div>
      </div>
    </fieldset>
  );
}
function save(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
