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
          <div className="ss-stack">
            <div className="ss-preview">
              <img
                src={activeScene.imageDataUrl}
                alt={activeScene.title}
                className="ss-preview-image"
              />
              {activeScene.dialogue && (
                <div className="ss-subtitle">
                  {activeScene.speaker ? `${activeScene.speaker}: ` : ''}
                  {activeScene.dialogue}
                </div>
              )}
            </div>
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
          </div>

          <div className="ss-stack">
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