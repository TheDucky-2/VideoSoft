
import React, { useState, useRef, useEffect } from "react";
import type { ExtractedFrame } from "../../types/frames";
import "./ImageGridSplitter.css";

interface ImageGridSplitterProps {
  onSendFramesToSequencer?: (frames: ExtractedFrame[]) => void;
}

export const ImageGridSplitter: React.FC<ImageGridSplitterProps> = ({
  onSendFramesToSequencer,
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [rows, setRows] = useState<number>(2);
  const [cols, setCols] = useState<number>(2);
  const [slices, setSlices] = useState<string[]>([]);

  const imageRef = useRef<HTMLImageElement | null>(null);

  // Handle image upload
  const handleFileChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    const url = URL.createObjectURL(file);

    setImageUrl(url);
    setSlices([]);

    e.target.value = "";
  };

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  // Handle row and column limits
  const handleRowsChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setRows(
      Math.min(
        10,
        Math.max(1, Math.floor(Number(e.target.value)))
      )
    );
    setSlices([]);
  };

  const handleColsChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setCols(
      Math.min(
        10,
        Math.max(1, Math.floor(Number(e.target.value)))
      )
    );
    setSlices([]);
  };

  // Split source image into individual panels
  const splitImage = () => {
    const img = imageRef.current;

    if (!img || !img.complete || !img.naturalWidth) return;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    const results: string[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Calculate exact boundaries to avoid losing edge pixels
        const startX = Math.floor(
          (c * img.naturalWidth) / cols
        );

        const endX = Math.floor(
          ((c + 1) * img.naturalWidth) / cols
        );

        const startY = Math.floor(
          (r * img.naturalHeight) / rows
        );

        const endY = Math.floor(
          ((r + 1) * img.naturalHeight) / rows
        );

        const pieceWidth = endX - startX;
        const pieceHeight = endY - startY;

        if (pieceWidth <= 0 || pieceHeight <= 0) return;

        canvas.width = pieceWidth;
        canvas.height = pieceHeight;

        ctx.clearRect(0, 0, pieceWidth, pieceHeight);

        ctx.drawImage(
          img,
          startX,
          startY,
          pieceWidth,
          pieceHeight,
          0,
          0,
          pieceWidth,
          pieceHeight
        );

        results.push(canvas.toDataURL("image/png"));
      }
    }

    setSlices(results);
  };

  // Download an individual panel
  const downloadSlice = (
    dataUrl: string,
    index: number
  ) => {
    const a = document.createElement("a");

    a.href = dataUrl;
    a.download = `slice_${index + 1}.png`;

    a.click();
  };

  // Send all extracted panels to the sequencer
  const handleSendAll = () => {
    if (!onSendFramesToSequencer || slices.length === 0) {
      return;
    }

    const batchId = Date.now();

    const frames: ExtractedFrame[] = slices.map(
      (dataUrl, idx) => ({
        id: `split-${batchId}-${idx}`,
        imageDataUrl: dataUrl,
        timestamp: idx * 2.5,
        duration: 2.5,
        label: `Panel ${idx + 1}`,
      })
    );

    onSendFramesToSequencer(frames);
  };

  return (
    <div className="image-grid-splitter p-6 bg-slate-900 text-slate-100 rounded-xl space-y-6">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">
            Image Grid Splitter
          </h2>

          <p className="text-sm text-slate-400">
            Upload a storyboard sheet or grid image and
            slice it into individual frames.
          </p>
        </div>

        <label className="cursor-pointer bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-lg text-sm font-medium transition">
          Upload Image

          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      </div>

      {/* Grid configuration */}
      <div className="flex flex-wrap items-end gap-4 bg-slate-800 p-4 rounded-lg">

        {/* Rows */}
        <div>
          <label
            htmlFor="splitter-rows"
            className="block text-xs text-slate-400 mb-1"
          >
            Rows
          </label>

          <input
            id="splitter-rows"
            type="number"
            min={1}
            max={10}
            step={1}
            value={rows}
            onChange={handleRowsChange}
            className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm"
          />
        </div>

        {/* Columns */}
        <div>
          <label
            htmlFor="splitter-columns"
            className="block text-xs text-slate-400 mb-1"
          >
            Columns
          </label>

          <input
            id="splitter-columns"
            type="number"
            min={1}
            max={10}
            step={1}
            value={cols}
            onChange={handleColsChange}
            className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm"
          />
        </div>

        {/* Split button */}
        <button
          type="button"
          onClick={splitImage}
          disabled={!imageUrl}
          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-1.5 rounded-lg text-sm font-medium transition"
        >
          Split into {rows * cols} Panels
        </button>

        {/* Sequencer button */}
        {slices.length > 0 && onSendFramesToSequencer && (
          <button
            type="button"
            onClick={handleSendAll}
            className="bg-amber-600 hover:bg-amber-500 px-4 py-1.5 rounded-lg text-sm font-medium transition"
          >
            Send All to Sequencer
          </button>
        )}
      </div>

      {/* Source image preview */}
      {imageUrl && (
        <div className="relative inline-block border border-slate-700 rounded-lg overflow-hidden">

          <img
            ref={imageRef}
            src={imageUrl}
            alt="Source grid"
            className="max-h-96 object-contain block"
          />

          {/* Grid overlay */}
          <div
            className="absolute inset-0 pointer-events-none grid"
            style={{
              gridTemplateRows: `repeat(${rows}, 1fr)`,
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
            }}
          >
            {Array.from({
              length: rows * cols,
            }).map((_, i) => (
              <div
                key={i}
                className="border border-cyan-400/60"
              />
            ))}
          </div>
        </div>
      )}

      {/* Extracted panels */}
      {slices.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {slices.map((src, i) => (
            <div
              key={i}
              className="bg-slate-800 p-2 rounded-lg space-y-2"
            >
              <img
                src={src}
                alt={`Slice ${i + 1}`}
                className="w-full rounded"
                loading="lazy"
              />

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Panel {i + 1}
                </span>

                <button
                  type="button"
                  onClick={() => downloadSlice(src, i)}
                  className="text-indigo-400 hover:text-indigo-300"
                >
                  Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
