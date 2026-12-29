# Anime Studio Toolkit

> A lightweight, browser-based production workspace for AI filmmakers, animators and independent creators.

![React](https://img.shields.io/badge/React-UI-61DAFB?logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite&logoColor=white) ![CSS](https://img.shields.io/badge/Styling-Plain%20CSS-1572B6)

## Overview

Anime Studio Toolkit brings everyday animation production utilities into one integrated workspace. It is designed to reduce repetitive work when preparing storyboard panels, extracting continuation frames from generated videos, assembling animatics and experimenting with cinematic color treatments.

The core editing operations use browser-native media and canvas APIs rather than requiring a dedicated GPU or an AI generation service. The toolkit complements external AI image and video generation tools; it does not generate animation itself.

## Features

| Tool | Capabilities |
| --- | --- |
| Image Grid Splitter | Upload storyboard sheets, configure rows and columns, split panels into individual PNG images and send frames to the sequencer. |
| Video Frame Extractor | Scrub videos, capture first, last and custom frames, step approximately one frame at a time at 24 FPS, download PNGs and transfer frames to the sequencer. |
| Storyboard Sequencer | Organize and reorder scenes, edit titles, speakers, dialogue, notes and durations, preview an animatic and export storyboard metadata as JSON. |
| Video Color Grader | Experiment with cinematic presets, adjust intensity, compare original and graded video and copy CSS filters. |

### Workspace

- Integrated navigation and frame transfer between tools.
- Light and dark themes with a remembered theme preference.
- Responsive desktop and mobile layouts with touch-friendly controls.
- Custom SVG branding and favicon.
- Standalone CSS without a Tailwind dependency.
- In-session component state preservation when switching tools.

## Production workflow

```mermaid
flowchart TD
    A[Storyboard sheet] --> B[Image Grid Splitter]
    B --> C[Individual panels]
    C --> D[External AI video generation]
    D --> E[Video Frame Extractor]
    E --> F[Continuation frame]
    F --> D
    C --> G[Storyboard Sequencer]
    E --> G
    D --> H[Video Color Grader]
    G --> I[Animatic and JSON metadata]
    H --> J[Color reference and CSS filter]
```

For example, split an eight-panel storyboard, use the panels as references in an external video generator, extract the ending frame of a generated clip and use it as the starting reference for the next clip. Send selected frames to the sequencer to plan shot order, dialogue and timing.

## Getting started

### Prerequisites

- Node.js (a version compatible with the project's installed Vite version)
- npm
- A modern browser such as Chrome, Edge, Firefox or Safari

### Installation

Clone your repository, open its root directory and run:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Access from your phone

Connect your computer and phone to the same Wi-Fi network, then run:

```bash
npm run dev -- --host 0.0.0.0
```

Open the network URL printed by Vite on your phone. Your firewall must permit the connection. Use a trusted network; the development server is not intended for public exposure.

### Production build

```bash
npm run build
npm run preview
```

These commands assume the standard Vite scripts are present in `package.json`. The default Vite build output is `dist/`, which can be deployed to a static hosting service.

## Project structure

```text
project/
├── index.html
├── package.json
├── public/
│   └── favicon.svg
└── src/
    ├── App.tsx
    ├── App.css
    ├── main.tsx
    ├── index.css
    ├── types/
    │   └── frames.ts
    └── components/
        ├── ImageGridSplitter/
        │   ├── ImageGridSplitter.tsx
        │   └── ImageGridSplitter.css
        ├── VideoFrameExtractor/
        │   ├── VideoFrameExtractor.tsx
        │   └── VideoFrameExtractor.css
        ├── StoryboardSequencer/
        │   ├── StoryboardSequencer.tsx
        │   └── StoryboardSequencer.css
        └── VideoColorGrader/
            ├── VideoColorGrader.tsx
            └── VideoColorGrader.css
```

## Technology stack

- **React:** component-based interface and state management.
- **TypeScript:** typed components and shared frame data.
- **Vite:** development server and production bundling.
- **CSS:** responsive layouts, component styling and themes.
- **Canvas API:** image splitting and video frame capture.
- **HTMLMediaElement API:** video playback and seeking.
- **CSS filters:** non-destructive color grading previews.
- **localStorage:** theme preference persistence.

## Privacy and performance

The core media tools are designed to process selected images and videos locally in the browser. No external AI API or cloud upload is required for those operations. Large videos, high-resolution PNGs and long storyboards can consume significant device memory, especially on phones. Use smaller batches when working on memory-constrained devices.

## Current limitations

- Frame stepping assumes approximately 24 FPS; seeking and last-frame capture are not guaranteed to be frame-accurate across all codecs or variable-frame-rate videos.
- Supported video formats depend on the browser and device.
- Color grading is a CSS-based preview, not an exported graded MP4.
- Storyboard JSON exports metadata rather than a rendered animation.
- Workspace data is held in memory and may be lost on refresh. Theme preference is stored separately.
- Clipboard access may require HTTPS or localhost.
- Full PWA installation and offline caching are not implemented.
- Physical-device compatibility and production build behavior should be verified before release.

## Proposed roadmap

- [ ] Installable Progressive Web App with offline support.
- [ ] Persistent projects using IndexedDB.
- [ ] Project import/export with image assets.
- [ ] ZIP downloads for extracted frames and storyboard panels.
- [ ] Configurable frame-rate stepping and more precise extraction.
- [ ] Animatic video export.
- [ ] Rendered color-graded video export.
- [ ] Subtitle and dialogue timing tools.
- [ ] Shot organization and continuation-frame management.

## Contributing

Ideas, bug reports and improvements are welcome, subject to the repository owner's contribution policy. When reporting a media issue, include your browser, operating system, video format and steps to reproduce it.

## License

A project license has not been specified here. Refer to the repository's LICENSE file if one is provided. Do not assume that public source availability grants permission to redistribute or modify the software.

---

Built for creators who want to spend more time telling stories and less time managing frames.
