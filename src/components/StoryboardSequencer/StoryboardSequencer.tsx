import React, { useState, useEffect, useRef } from 'react';
import type { ExtractedFrame } from '../../types/frames';
import './StoryboardSequencer.css';

export interface SceneCard {
  id: string;
  imageDataUrl: string;
  title: string;
  speaker: string;
  dialogue: string;
  notes: string;
  duration: number;
  sourceTimestamp?: number;
}

interface StoryboardSequencerProps {
  incomingFrames?: ExtractedFrame[];
  onFramesConsumed?: () => void;
}

const formatTimestamp = (seconds?: number) => {
  if (seconds === undefined) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
};


type PreviewView = { zoom: number; x: number; y: number };

const FIT_VIEW: PreviewView = { zoom: 1, x: 0, y: 0 };
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.25;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/** Keep the visible image within the viewport while panning. */
function constrainView(
  view: PreviewView,
  viewport: HTMLDivElement | null,
  image: HTMLImageElement | null,
): PreviewView {
  if (!viewport || !image?.naturalWidth || !image.naturalHeight || view.zoom <= 1) {
    return { ...view, x: 0, y: 0 };
  }

  // Calculate the real object-fit: contain image size, not the letterboxed box.
  const fitScale = Math.min(
    viewport.clientWidth / image.naturalWidth,
    viewport.clientHeight / image.naturalHeight,
  );
  const width = image.naturalWidth * fitScale * view.zoom;
  const height = image.naturalHeight * fitScale * view.zoom;
  const maxX = Math.max(0, (width - viewport.clientWidth) / 2);
  const maxY = Math.max(0, (height - viewport.clientHeight) / 2);

  return {
    ...view,
    x: clamp(view.x, -maxX, maxX),
    y: clamp(view.y, -maxY, maxY),
  };
}

interface FrameViewerProps {
  scene: SceneCard;
  children: React.ReactNode;
}

/** Inspection-only zoom: source image, durations and exported metadata stay unchanged. */
const FrameViewer: React.FC<FrameViewerProps> = ({ scene, children }) => {
  const [view, setView] = useState<PreviewView>(FIT_VIEW);
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const resetView = () => setView(FIT_VIEW);

  const changeZoom = (nextZoom: number | ((current: number) => number)) => {
    setView((previous) => {
      const requested = typeof nextZoom === 'function' ? nextZoom(previous.zoom) : nextZoom;
      const zoom = clamp(requested, MIN_ZOOM, MAX_ZOOM);
      const ratio = zoom / previous.zoom;
      return constrainView(
        { zoom, x: previous.x * ratio, y: previous.y * ratio },
        viewportRef.current,
        imageRef.current,
      );
    });
  };

  // Every newly selected frame starts fitted to the canvas.
  useEffect(() => {
    setView(FIT_VIEW);
    setIsDragging(false);
    dragRef.current = null;
  }, [scene.id]);

  // Recalculate pan limits when changing orientation, resizing, or entering fullscreen.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () =>
      setView((previous) => constrainView(previous, viewport, imageRef.current));

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(viewport);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Ctrl/Cmd + wheel zooms the viewer without preventing normal page scrolling.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setView((previous) => {
        const zoom = clamp(
          previous.zoom + (event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        const ratio = zoom / previous.zoom;
        return constrainView(
          { zoom, x: previous.x * ratio, y: previous.y * ratio },
          viewport,
          imageRef.current,
        );
      });
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () =>
      setIsFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Phone/browser fallback if the native fullscreen API isn't supported.
  useEffect(() => {
    if (!isExpanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded]);

  const toggleFullscreen = async () => {
    if (isExpanded) {
      setIsExpanded(false);
      return;
    }
    if (document.fullscreenElement === stageRef.current) {
      await document.exitFullscreen();
      return;
    }

    try {
      if (!stageRef.current?.requestFullscreen) {
        setIsExpanded(true);
        return;
      }
      await stageRef.current.requestFullscreen();
    } catch {
      setIsExpanded(true);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (view.zoom <= MIN_ZOOM || !event.isPrimary || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('.ss-subtitle')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: view.x,
      originY: view.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    setView((previous) =>
      constrainView(
        {
          ...previous,
          x: drag.originX + event.clientX - drag.startX,
          y: drag.originY + event.clientY - drag.startY,
        },
        viewportRef.current,
        imageRef.current,
      ),
    );
  };

  const stopDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const expanded = isFullscreen || isExpanded;

  return (
    <div
      ref={stageRef}
      className={`ss-stack ss-viewer${isExpanded ? ' ss-viewer-expanded' : ''}`}
    >
      <div className="ss-viewer-toolbar">
        <div className="ss-zoom-controls">
          <button
            type="button"
            className="ss-button ss-small ss-zoom-button"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={view.zoom <= MIN_ZOOM}
            onClick={() => changeZoom((zoom) => zoom - ZOOM_STEP)}
          >−</button>
          <input
            className="ss-zoom-slider"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={view.zoom}
            onChange={(event) => changeZoom(Number(event.target.value))}
            aria-label="Preview zoom"
            aria-valuetext={`${Math.round(view.zoom * 100)}% of fitted image`}
          />
          <button
            type="button"
            className="ss-button ss-small ss-zoom-button"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={view.zoom >= MAX_ZOOM}
            onClick={() => changeZoom((zoom) => zoom + ZOOM_STEP)}
          >+</button>
          <span className="ss-zoom-value">{Math.round(view.zoom * 100)}%</span>
          <button type="button" className="ss-button ss-small" onClick={resetView}>
            Fit
          </button>
        </div>
        <div className="ss-actions">
          {scene.dialogue && (
            <button
              type="button"
              className="ss-button ss-small"
              aria-pressed={showSubtitles}
              onClick={() => setShowSubtitles((value) => !value)}
            >
              {showSubtitles ? 'Hide text' : 'Show text'}
            </button>
          )}
          <button
            type="button"
            className="ss-button ss-small"
            aria-pressed={expanded}
            onClick={toggleFullscreen}
          >
            {expanded ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`ss-preview${view.zoom > MIN_ZOOM ? ' ss-preview-zoomed' : ''}${isDragging ? ' ss-preview-dragging' : ''}`}
        tabIndex={0}
        aria-label="Frame preview. Use plus or minus to zoom, zero to fit, or arrow keys to pan."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
        onLostPointerCapture={stopDragging}
        onDoubleClick={(event) => {
          if (!(event.target as HTMLElement).closest('.ss-subtitle')) {
            changeZoom((zoom) => zoom > MIN_ZOOM ? MIN_ZOOM : 2);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            changeZoom((zoom) => zoom + ZOOM_STEP);
          } else if (event.key === '-') {
            event.preventDefault();
            changeZoom((zoom) => zoom - ZOOM_STEP);
          } else if (event.key === '0') {
            event.preventDefault();
            resetView();
          } else if (view.zoom > MIN_ZOOM && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            setView((previous) => constrainView({
              ...previous,
              x: previous.x + (event.key === 'ArrowLeft' ? 40 : event.key === 'ArrowRight' ? -40 : 0),
              y: previous.y + (event.key === 'ArrowUp' ? 40 : event.key === 'ArrowDown' ? -40 : 0),
            }, viewportRef.current, imageRef.current));
          }
        }}
      >
        <img
          ref={imageRef}
          src={scene.imageDataUrl}
          alt={scene.title}
          className="ss-preview-image"
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
          onLoad={() => setView((previous) => constrainView(previous, viewportRef.current, imageRef.current))}
        />
        {showSubtitles && scene.dialogue && (
          <div className="ss-subtitle">
            {scene.speaker ? `${scene.speaker}: ` : ''}
            {scene.dialogue}
          </div>
        )}
      </div>
      <div className="ss-viewer-hint">
        {view.zoom > MIN_ZOOM ? 'Drag to inspect the frame · Fit to reset' : 'Double-click to zoom · Ctrl/Cmd + scroll'}
      </div>
      {children}
    </div>
  );
};

export const StoryboardSequencer: React.FC<StoryboardSequencerProps> = ({
  incomingFrames = [],
  onFramesConsumed,
}) => {
  const [scenes, setScenes] = useState<SceneCard[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (incomingFrames.length === 0) return;
    const unseen = incomingFrames.filter((f) => !seenIdsRef.current.has(f.id));
    if (unseen.length > 0) {
      unseen.forEach((f) => seenIdsRef.current.add(f.id));
      const newCards: SceneCard[] = unseen.map((f, idx) => ({
        id: f.id,
        imageDataUrl: f.imageDataUrl,
        title: f.label || `Scene ${scenes.length + idx + 1}`,
        speaker: '',
        dialogue: '',
        notes: '',
        duration: f.duration ?? 2.5,
        sourceTimestamp: f.timestamp,
      }));
      setScenes((prev) => [...prev, ...newCards]);
    }
    onFramesConsumed?.();
  }, [incomingFrames, onFramesConsumed, scenes.length]);

  useEffect(() => {
    if (!isPlaying || scenes.length === 0) return;
    const current = scenes[activeIndex] ?? scenes[0];
    const timer = setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % scenes.length);
    }, (current?.duration ?? 2.5) * 1000);
    return () => clearTimeout(timer);
  }, [isPlaying, activeIndex, scenes]);

  const handleUploadImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setScenes((prev) => [
            ...prev,
            {
              id: `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              imageDataUrl: reader.result as string,
              title: file.name.replace(/\.[^/.]+$/, ''),
              speaker: '',
              dialogue: '',
              notes: '',
              duration: 2.5,
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const updateScene = (index: number, patch: Partial<SceneCard>) => {
    setScenes((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const moveScene = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= scenes.length) return;
    setScenes((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setActiveIndex(target);
  };

  const exportJson = () => {
    const payload = scenes.map(({ imageDataUrl, ...meta }, idx) => ({
      order: idx + 1,
      ...meta,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'storyboard-sequence.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeScene = scenes[activeIndex];

  return (
    <div className="storyboard-sequencer">
      <div className="ss-header">
        <div>
          <h2 className="ss-title">Storyboard Sequencer</h2>
          <p className="ss-description">
            Sequence shots, add dialogue and notes, and preview your animatic.
          </p>
        </div>
        <div className="ss-actions">
          <label className="ss-button ss-primary">
            + Add Images
            <input type="file" multiple accept="image/*" onChange={handleUploadImages} className="ss-file" />
          </label>
          <button
            onClick={exportJson}
            disabled={scenes.length === 0}
            className="ss-button"
          >
            Export JSON
          </button>
        </div>
      </div>

      {activeScene ? (
        <div className="ss-workspace">
          <FrameViewer scene={activeScene}>
            <div className="ss-transport">
              <div className="ss-actions">
                <button
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="ss-button ss-small"
                >
                  Prev
                </button>
                <button
                  onClick={() => setIsPlaying((p) => !p)}
                  className="ss-button ss-small ss-play"
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  onClick={() => setActiveIndex((i) => Math.min(scenes.length - 1, i + 1))}
                  className="ss-button ss-small"
                >
                  Next
                </button>
              </div>
              <span className="ss-counter">
                Shot {activeIndex + 1} / {scenes.length}
              </span>
            </div>
          </FrameViewer>

          <div className="ss-stack ss-editor">
            <input
              type="text"
              value={activeScene.title}
              onChange={(e) => updateScene(activeIndex, { title: e.target.value })}
              placeholder="Scene Title"
              className="ss-field"
            />
            <div className="ss-field-row">
              <input
                type="text"
                value={activeScene.speaker}
                onChange={(e) => updateScene(activeIndex, { speaker: e.target.value })}
                placeholder="Speaker (optional)"
                className="ss-field"
              />
              <input
                type="number"
                step={0.1}
                min={0.2}
                value={activeScene.duration}
                onChange={(e) => updateScene(activeIndex, { duration: Number(e.target.value) })}
                placeholder="Duration (s)"
                className="ss-field"
              />
            </div>
            <textarea
              rows={2}
              value={activeScene.dialogue}
              onChange={(e) => updateScene(activeIndex, { dialogue: e.target.value })}
              placeholder="Dialogue line for this scene..."
              className="ss-field"
            />
            <textarea
              rows={2}
              value={activeScene.notes}
              onChange={(e) => updateScene(activeIndex, { notes: e.target.value })}
              placeholder="Action / camera notes..."
              className="ss-field"
            />
          </div>
        </div>
      ) : (
        <div className="ss-empty">
          Upload images or send frames from the Splitter / Extractor to start sequencing.
        </div>
      )}

      {scenes.length > 0 && (
        <div className="ss-timeline">
          {scenes.map((scene, idx) => (
            <div
              key={scene.id}
              onClick={() => setActiveIndex(idx)}
              className={`ss-card ${
                idx === activeIndex
                  ? 'ss-card-active'
                  : ''
              }`}
            >
              <img src={scene.imageDataUrl} alt={scene.title} className="ss-thumbnail" />
              <div className="ss-card-meta">
                <span className="ss-card-title">{scene.title}</span>
                <span className="ss-muted">{scene.duration}s</span>
              </div>
              {scene.sourceTimestamp !== undefined && (
                <div className="ss-timestamp">
                  {formatTimestamp(scene.sourceTimestamp)}
                </div>
              )}
              <div className="ss-card-actions">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    moveScene(idx, -1);
                  }}
                >
                  ←
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    moveScene(idx, 1);
                  }}
                >
                  →
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setScenes((prev) => prev.filter((_, i) => i !== idx));
                    setActiveIndex((prev) => Math.max(0, Math.min(prev, scenes.length - 2)));
                  }}
                  className="ss-delete"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};