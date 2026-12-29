import React, { useState, useRef, useEffect } from 'react';
import type { ExtractedFrame } from '../../types/frames';
import './VideoFrameExtractor.css';

interface VideoFrameExtractorProps {
  onSendFrame?: (frame: ExtractedFrame) => void;
  onSendAllFrames?: (frames: ExtractedFrame[]) => void;
}

const formatTime = (seconds: number) => {
  const cs = Math.max(0, Math.round(seconds * 100));
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};

export const VideoFrameExtractor: React.FC<VideoFrameExtractorProps> = ({ onSendFrame, onSendAllFrames }) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cancelSeek = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    cancelSeek.current?.();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    cancelSeek.current?.();
    setVideoUrl(URL.createObjectURL(file));
    setFrames([]); setDuration(0); setCurrentTime(0);
    setReady(false); setBusy(false); setError('');
    e.target.value = '';
  };

  const handleScrub = (time: number) => {
    const video = videoRef.current;
    if (!video || busy || !Number.isFinite(time)) return;
    video.pause();
    const clamped = Math.max(0, Math.min(duration, time));
    video.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const captureCurrentFrame = (label?: string) => {
    const video = videoRef.current;
    if (!video || video.seeking || video.readyState < 2 || !video.videoWidth) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(video, 0, 0);
      const ts = Number(video.currentTime.toFixed(2));
      const frame: ExtractedFrame = {
        id: `frame-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        imageDataUrl: canvas.toDataURL('image/png'),
        timestamp: ts,
        label: label || `Custom Frame @ ${ts.toFixed(2)}s`,
      };
      setFrames(prev => [...prev, frame].sort((a, b) => a.timestamp - b.timestamp));
      setError('');
    } catch { setError('Unable to capture this frame.'); }
  };

  const captureAtTime = (time: number, label: string) => {
    const video = videoRef.current;
    if (!video || !ready || busy) return;
    video.pause();
    const target = Math.max(0, Math.min(duration, time));
    if (!video.seeking && Math.abs(video.currentTime - target) < 0.0001) {
      captureCurrentFrame(label); return;
    }
    setBusy(true);
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      cancelSeek.current = null;
    };
    const onSeeked = () => {
      cleanup(); setBusy(false); captureCurrentFrame(label);
    };
    cancelSeek.current = cleanup;
    video.addEventListener('seeked', onSeeked);
    timer = setTimeout(() => { cleanup(); setBusy(false); setError('Video seek timed out. Please retry.'); }, 5000);
    video.currentTime = target;
    setCurrentTime(target);
  };

  const handleSendAll = () => {
    if (!onSendAllFrames || !frames.length) return;
    onSendAllFrames(frames.map((f, i) => ({ ...f, duration: frames[i + 1] ? Math.max(0.5, Number((frames[i + 1].timestamp - f.timestamp).toFixed(2))) : 2.5 })));
  };

  const downloadFrame = (frame: ExtractedFrame) => {
    const a = document.createElement('a');
    a.href = frame.imageDataUrl;
    a.download = `frame-${frame.timestamp.toFixed(2)}s.png`;
    a.click();
  };

  return (
    <div className="video-frame-extractor">
      <header className="vfe-header">
        <div><h2>Video Frame Extractor</h2><p>Capture first, last or custom frames from your video.</p></div>
        <label className="vfe-button vfe-primary">Upload Video
          <input className="vfe-file" type="file" accept="video/*" onChange={handleFileChange} />
        </label>
      </header>
      {error && <p className="vfe-error" role="alert">{error}</p>}
      {!videoUrl && <div className="vfe-empty">Upload a video to begin extracting frames.</div>}
      {videoUrl && <div className="vfe-workspace">
        <video key={videoUrl} ref={videoRef} src={videoUrl} controls playsInline preload="auto" className="vfe-video"
          onLoadedMetadata={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onLoadedData={() => setReady(true)} onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
          onError={() => { setReady(false); setError('Unable to load this video. Check the file format.'); }} />
        <div className="vfe-scrubber">
          <div className="vfe-timeline-header">
            <span className="vfe-time">{formatTime(currentTime)} / {formatTime(duration)}</span>
            <div className="vfe-step-controls">
              <button type="button" className="vfe-button vfe-small" disabled={!ready || busy} onClick={() => handleScrub(currentTime - 1 / 24)} title="Step back approximately one frame at 24fps">−1f</button>
              <button type="button" className="vfe-button vfe-small" disabled={!ready || busy} onClick={() => handleScrub(currentTime + 1 / 24)} title="Step forward approximately one frame at 24fps">+1f</button>
              <label className="vfe-time-input">Go to (s): <input type="number" min={0} max={duration} step={0.01} value={Number(currentTime.toFixed(2))} disabled={!ready || busy} onChange={e => handleScrub(Number(e.target.value))} /></label>
            </div>
          </div>
          <input className="vfe-range" aria-label="Video timestamp" type="range" min={0} max={duration} step={0.01} value={currentTime} disabled={!ready || busy} onChange={e => handleScrub(Number(e.target.value))} />
        </div>
        <div className="vfe-capture-controls">
          <button type="button" className="vfe-button" disabled={!ready || busy} onClick={() => captureAtTime(0, 'First Frame')}>Capture First Frame</button>
          <button type="button" className="vfe-button vfe-success" disabled={!ready || busy} onClick={() => { videoRef.current?.pause(); captureCurrentFrame(); }}>Capture Custom Frame ({currentTime.toFixed(2)}s)</button>
          <button type="button" className="vfe-button" disabled={!ready || busy} onClick={() => captureAtTime(Math.max(0, duration - 0.05), 'Last Frame')}>Capture Last Frame</button>
          {frames.length > 0 && onSendAllFrames && <button type="button" className="vfe-button vfe-warning vfe-send-all" onClick={handleSendAll}>Send All ({frames.length}) to Sequencer</button>}
        </div>
        {busy && <p role="status">Seeking frame…</p>}
      </div>}
      {frames.length > 0 && <section className="vfe-gallery" aria-label="Extracted frames">
        {frames.map(frame => <article key={frame.id} className="vfe-card">
          <img src={frame.imageDataUrl} alt={frame.label || 'Extracted frame'} loading="lazy" />
          <div className="vfe-card-label" title={frame.label}>{frame.label}</div>
          <div className="vfe-time">{formatTime(frame.timestamp)}</div>
          <div className="vfe-card-actions">
            <button type="button" className="vfe-link" onClick={() => downloadFrame(frame)}>Download PNG</button>
            {onSendFrame && <button type="button" className="vfe-link vfe-timeline-link" onClick={() => onSendFrame(frame)}>+ Timeline</button>}
            <button type="button" className="vfe-link vfe-remove" aria-label="Remove frame" onClick={() => setFrames(prev => prev.filter(f => f.id !== frame.id))}>✕</button>
          </div>
        </article>)}
      </section>}
    </div>
  );
};
