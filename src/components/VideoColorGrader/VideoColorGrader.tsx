import React, { useState, useRef, useEffect } from 'react';
import './VideoColorGrader.css';

interface ColorPreset {
  name: string;
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
  hueRotate: number;
}

const PRESETS: ColorPreset[] = [
  { name: 'Original', brightness: 100, contrast: 100, saturate: 100, sepia: 0, hueRotate: 0 },
  { name: 'Warm Sunset', brightness: 105, contrast: 110, saturate: 130, sepia: 25, hueRotate: -10 },
  { name: 'Cool Cinema', brightness: 95, contrast: 115, saturate: 85, sepia: 0, hueRotate: 15 },
  { name: 'Vintage Film', brightness: 98, contrast: 90, saturate: 75, sepia: 35, hueRotate: -5 },
  { name: 'Noir B&W', brightness: 100, contrast: 135, saturate: 0, sepia: 0, hueRotate: 0 },
  { name: 'Golden Hour', brightness: 108, contrast: 105, saturate: 125, sepia: 30, hueRotate: -8 },
  { name: 'Moody Matte', brightness: 92, contrast: 88, saturate: 80, sepia: 10, hueRotate: 5 },
];

export const VideoColorGrader: React.FC<{incoming?:File}> = ({incoming}) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [preset, setPreset] = useState<ColorPreset>(PRESETS[0]);
  const [intensity, setIntensity] = useState(100);
  const [split, setSplit] = useState(50);
  const [copyStatus, setCopyStatus] = useState('');
  const [playbackError, setPlaybackError] = useState('');
  const origRef = useRef<HTMLVideoElement | null>(null);
  const gradedRef = useRef<HTMLVideoElement | null>(null);

  useEffect(()=>{if(incoming){setVideoUrl(URL.createObjectURL(incoming));setPlaybackError('')}},[incoming]);
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoUrl(URL.createObjectURL(file));
    setPlaybackError('');
    e.target.value = '';
  };

  useEffect(() => () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  useEffect(() => { setCopyStatus(''); }, [preset, intensity]);

  const factor = intensity / 100;
  const lerp = (base: number, target: number) => Math.round(base + (target - base) * factor);
  const filterCss = `brightness(${lerp(100, preset.brightness)}%) contrast(${lerp(100, preset.contrast)}%) saturate(${lerp(100, preset.saturate)}%) sepia(${lerp(0, preset.sepia)}%) hue-rotate(${lerp(0, preset.hueRotate)}deg)`;

  const syncSeek = () => {
    const original = origRef.current;
    const graded = gradedRef.current;
    if (original && graded && graded.readyState >= 1) {
      graded.currentTime = original.currentTime;
    }
  };

  const syncPlay = () => {
    const graded = gradedRef.current;
    if (!graded) return;
    syncSeek();
    graded.play().catch((error: DOMException) => {
      if (error.name !== 'AbortError') setPlaybackError('Comparison playback failed. Try pausing and playing again.');
    });
  };

  const syncPause = () => gradedRef.current?.pause();
  const syncRate = () => {
    if (origRef.current && gradedRef.current) gradedRef.current.playbackRate = origRef.current.playbackRate;
  };
  const syncDrift = () => {
    const original = origRef.current;
    const graded = gradedRef.current;
    if (original && graded && Math.abs(original.currentTime - graded.currentTime) > 0.15) syncSeek();
  };

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(`filter: ${filterCss};`);
      setCopyStatus('Copied!');
    } catch {
      setCopyStatus('Copy failed. Select the CSS text manually.');
    }
  };

  return (
    <div className="video-color-grader">
      <header className="vcg-header">
        <div>
          <h2>Video Color Grader</h2>
          <p>Preview 7 built-in presets with live before/after split comparison.</p>
        </div>
        <label className="vcg-button vcg-primary">
          Upload Video
          <input type="file" accept="video/*" onChange={handleFileChange} className="vcg-file-input" />
        </label>
      </header>

      <div className="vcg-presets" role="group" aria-label="Color presets">
        {PRESETS.map((p) => (
          <button type="button" key={p.name} onClick={() => setPreset(p)} aria-pressed={preset.name === p.name}
            className={`vcg-button vcg-preset ${preset.name === p.name ? 'vcg-preset-active' : ''}`}>
            {p.name}
          </button>
        ))}
      </div>

      {videoUrl ? (
        <div className="vcg-workspace">
          <div className="vcg-preview" key={videoUrl}>
            <video ref={origRef} src={videoUrl} controls playsInline
              onPlay={syncPlay} onPlaying={syncPlay} onPause={syncPause} onEnded={syncPause}
              onWaiting={syncPause} onSeeked={syncSeek} onRateChange={syncRate} onTimeUpdate={syncDrift}
              className="vcg-video vcg-original" />
            <video ref={gradedRef} src={videoUrl} muted playsInline aria-hidden="true"
              onLoadedMetadata={syncSeek} className="vcg-video vcg-graded"
              style={{ filter: filterCss, clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            {split > 0 && <span className="vcg-preview-label vcg-after">Graded</span>}
            {split < 100 && <span className="vcg-preview-label vcg-before">Original</span>}
            {split > 0 && split < 100 && <div className="vcg-divider" style={{ left: `${split}%` }} aria-hidden="true" />}
          </div>
          {playbackError && <p className="vcg-status" role="alert">{playbackError}</p>}
          <div className="vcg-controls">
            <label className="vcg-control">
              <span className="vcg-control-label"><span>Preset Intensity</span><span>{intensity}%</span></span>
              <input type="range" min={0} max={100} value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} />
            </label>
            <label className="vcg-control">
              <span className="vcg-control-label"><span>Before / After Split</span><span>{split}%</span></span>
              <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} />
            </label>
          </div>
          <div className="vcg-css-output">
            <code>filter: {filterCss};</code>
            <button type="button" onClick={copyCss} className="vcg-button">{copyStatus === 'Copied!' ? 'Copied!' : 'Copy CSS'}</button>
          </div>
          <span className="vcg-status" role="status">{copyStatus}</span>
        </div>
      ) : <div className="vcg-empty">Upload a video to preview your color grade.</div>}
    </div>
  );
};
