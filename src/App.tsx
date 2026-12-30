import { useState, useEffect } from "react";
import type { ExtractedFrame } from "./types/frames";
import { ImageGridSplitter } from "./components/ImageGridSplitter/ImageGridSplitter";
import { VideoFrameExtractor } from "./components/VideoFrameExtractor/VideoFrameExtractor";
import { StoryboardSequencer } from "./components/StoryboardSequencer/StoryboardSequencer";
import { VideoColorGrader } from "./components/VideoColorGrader/VideoColorGrader";
import { ObjectRemover } from "./components/ObjectRemover/ObjectRemover";
import "./App.css";

type Tab = "splitter" | "extractor" | "sequencer" | "grader" | "cleanup";

const tabs: { id: Tab; label: string }[] = [
  { id: "splitter", label: "Image Splitter" },
  { id: "extractor", label: "Frame Extractor" },
  { id: "sequencer", label: "Storyboard Sequencer" },
  { id: "cleanup", label: "Object Remover" },
  { id: "grader", label: "Color Grader" },
];

export function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("studio-theme") === "light"
        ? "light"
        : "dark";
    } catch {
      return "dark";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("studio-theme", theme);
    } catch {
      /* Storage unavailable */
    }
  }, [theme]);

  const [panel, setPanel] = useState<File>();
  const [cleaned, setCleaned] = useState<File>();
  const [activeTab, setActiveTab] = useState<Tab>("splitter");
  const [queuedFrames, setQueuedFrames] = useState<ExtractedFrame[]>([]);

  const selectTab = (tab: Tab) => {
    // Pause native video playback in the outgoing panel.
    document
      .getElementById(`studio-panel-${activeTab}`)
      ?.querySelectorAll("video")
      .forEach((video) => video.pause());
    setActiveTab(tab);
  };

  const enqueueFrames = (frames: ExtractedFrame[]) => {
    setQueuedFrames((prev) => [...prev, ...frames]);
    selectTab("sequencer");
  };

  return (
    <div className="studio-app" data-theme={theme}>
      <div className="studio-shell">
        <header className="studio-header">
          <div className="studio-brand">
            <svg className="studio-logo" viewBox="0 0 48 48" aria-hidden="true">
              <rect width="48" height="48" rx="12" fill="#4f46e5" />
              <path
                d="M10 19h28v19H10zM10 15l26-7 2 7-28 7z"
                fill="none"
                stroke="white"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <path d="m20 24 10 5-10 5z" fill="white" />
              <path d="m17 13 5 6m5-9 5 6" stroke="white" strokeWidth="2" />
            </svg>
            <h1 className="studio-title">Anime Studio Toolkit</h1>
          </div>
          <button
            type="button"
            className="studio-theme-toggle"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <nav className="studio-switcher" aria-label="Studio tools">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                aria-pressed={activeTab === tab.id}
                aria-controls={`studio-panel-${tab.id}`}
                className={`studio-tab${activeTab === tab.id ? " studio-tab-active" : ""}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </header>
        <main className="studio-workspace">
          <section
            id="studio-panel-splitter"
            className="studio-panel"
            hidden={activeTab !== "splitter"}
            aria-label="Image Splitter"
          >
            <ImageGridSplitter
              onClean={(f) => {
                setPanel(f);
                selectTab("cleanup");
              }}
              onSendFramesToSequencer={enqueueFrames}
            />
          </section>
          <section
            id="studio-panel-extractor"
            className="studio-panel"
            hidden={activeTab !== "extractor"}
            aria-label="Frame Extractor"
          >
            <VideoFrameExtractor
              onSendFrame={(frame) => enqueueFrames([frame])}
              onSendAllFrames={enqueueFrames}
            />
          </section>
          <section
            id="studio-panel-sequencer"
            className="studio-panel"
            hidden={activeTab !== "sequencer"}
            aria-label="Storyboard Sequencer"
          >
            <StoryboardSequencer
              incomingFrames={queuedFrames}
              onFramesConsumed={() => setQueuedFrames([])}
            />
          </section>
          <section
            id="studio-panel-grader"
            className="studio-panel"
            hidden={activeTab !== "grader"}
            aria-label="Color Grader"
          >
            <VideoColorGrader incoming={cleaned} />
          </section>
          <section
            id="studio-panel-cleanup"
            className="studio-panel"
            hidden={activeTab !== "cleanup"}
            aria-label="Object Remover"
          >
            <ObjectRemover
              incoming={panel}
              onFrame={(frame) => enqueueFrames([frame])}
              onVideo={(file) => {
                setCleaned(file);
                selectTab("grader");
              }}
            />
          </section>
        </main>
      </div>
    </div>
  );
}

export default App;
