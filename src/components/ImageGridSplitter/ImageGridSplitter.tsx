import { useState, useEffect } from "react";
import { zipSync } from "fflate";
import type { ExtractedFrame } from "../../types/frames";
export function ImageGridSplitter({
  onSendFramesToSequencer,
  onClean,
}: {
  onSendFramesToSequencer: (frames: ExtractedFrame[]) => void;
  onClean?: (file: File) => void;
}) {
  const [img, set] = useState<HTMLImageElement>(),
    [rows, R] = useState(2),
    [cols, C] = useState(2),
    [panels, P] = useState<ExtractedFrame[]>([]),
    [error, M] = useState("");
  useEffect(
    () => () => {
      if (img) URL.revokeObjectURL(img.src);
    },
    [img],
  );
  function split() {
    if (!img) return;
    if (img.width < cols || img.height < rows) {
      M("Grid exceeds image dimensions.");
      return;
    }
    const canvas = document.createElement("canvas");
    P(
      Array.from({ length: rows * cols }, (_, i) => {
        const x = i % cols,
          y = Math.floor(i / cols),
          w = img.width / cols,
          h = img.height / rows,
          l = Math.round(x * w),
          t = Math.round(y * h);
        canvas.width = Math.round((x + 1) * w) - l;
        canvas.height = Math.round((y + 1) * h) - t;
        canvas.getContext("2d")!.drawImage(img, -l, -t);
        return {
          id: crypto.randomUUID(),
          label: "Panel-" + String(i + 1).padStart(3, "0"),
          imageDataUrl: canvas.toDataURL(),
          timestamp: i,
        };
      }),
    );
    M("");
  }
  async function archive() {
    const files: Record<string, Uint8Array> = {};
    for (const p of panels)
      files[p.label + ".png"] = new Uint8Array(
        await (await fetch(p.imageDataUrl)).arrayBuffer(),
      );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([new Uint8Array(zipSync(files, { level: 0 }))]),
    );
    a.download = "Panels.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return (
    <div className="cleanup">
      <h2>Image Splitter</h2>
      <input
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          P([]);
          set(undefined);
          M("");
          const source = new Image();
          source.onload = () => {
            set(source);
          };
          source.onerror = () => M("Cannot decode this image.");
          source.src = URL.createObjectURL(f);
        }}
      />
      <p>{error}</p>
      {img && (
        <>
          <div
            style={{
              position: "relative",
              width: "fit-content",
              margin: "auto",
            }}
          >
            <img
              alt="Grid preview"
              src={img.src}
              key={img.src}
              style={{ maxHeight: "44vh", maxWidth: "100%", display: "block" }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(90deg,#a5b4fc 1px, transparent 1px),linear-gradient(#a5b4fc 1px,transparent 1px)",
                backgroundSize: 100 / cols + "% " + 100 / rows + "%",
              }}
            />
          </div>
          {["Rows", "Columns"].map((name, i) => (
            <label key={name}>
              {" "}
              {name}{" "}
              <select
                value={i ? cols : rows}
                onChange={(e) => {
                  P([]);
                  (i ? C : R)(+e.target.value);
                }}
              >
                {Array.from({ length: 12 }, (_, j) => (
                  <option key={j}>{j + 1}</option>
                ))}
              </select>
            </label>
          ))}
          <button className="accent" onClick={split}>
            Split panels
          </button>
        </>
      )}
      {!!panels.length && (
        <>
          <button onClick={archive}>Download all ZIP</button>
          <button onClick={() => onSendFramesToSequencer(panels)}>
            Send all to storyboard
          </button>
          <div className="tiles">
            {panels.map((p) => (
              <article key={p.id}>
                <img alt={p.label} src={p.imageDataUrl} />
                <a href={p.imageDataUrl} download={p.label + ".png"}>
                  {p.label} ↓ PNG
                </a>
                {onClean && (
                  <button
                    onClick={async () =>
                      onClean(
                        new File(
                          [await (await fetch(p.imageDataUrl)).blob()],
                          p.label + ".png",
                          { type: "image/png" },
                        ),
                      )
                    }
                  >
                    Clean panel
                  </button>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
