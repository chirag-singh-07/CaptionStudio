# Caption Studio

A local-first AI video captioning workstation built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Zustand**, **Remotion**, **FFmpeg / FFprobe**, **SQLite + Drizzle ORM**, and **OpenAI Speech Transcription**.

---

## Features

- **Project Dashboard**: Create, rename, duplicate, delete, and import/export (`.json`) video projects with SQLite persistence and auto-generated thumbnails.
- **Streaming Video Upload & Media Pipeline**: Drag-and-drop or browse MP4, MOV, WebM, MKV, and M4V files streamed directly to disk (`busboy`), validated and probed with `ffprobe` for resolution, FPS, duration, aspect ratio, and audio tracks.
- **AI Speech Transcription (4 Language Modes)**:
  - **English**: Accurate punctuation and technical term preservation.
  - **Hinglish**: Code-mixed Roman Hindi + English preservation (does not auto-translate into formal Hindi).
  - **Gujarati (ગુજરાતી)**: Native Gujarati Unicode script with `Noto Sans Gujarati` typography and natural English terms preserved.
  - **Auto Detect**: Detects primary spoken language with manual override.
  - Modular 7-stage pipeline: Audio extraction -> Preprocessing -> Language detection -> Speech transcription -> DP / acoustic-energy word alignment -> Segmentation -> Formatting.
- **Interactive Caption Editor & Timeline**:
  - Edit text, start/end timestamps, and word-level timings.
  - Split at any word, merge multiple selected captions, duplicate, reorder, search, and multi-select.
  - Drag clips horizontally, resize start/end handles with magnetic snapping, zoom (`15–200 px/s`), and drag captions directly on the video stage to reposition.
  - Full Undo / Redo (`Ctrl+Z` / `Ctrl+Shift+Z`) + auto-save to SQLite + IndexedDB browser recovery.
- **20 Deterministic Animations & 18 Style Presets**:
  - Word Pop, Bounce, Fade In, Slide Up, Slide Left, Zoom In, Typewriter, Glitch, Karaoke Highlight, Scale Pop, Blur Reveal, Elastic Bounce, Wipe Reveal, Neon Flicker, Smooth Word Reveal, Word-by-Word Highlight, Spring, Minimal Fade, Punchy Creator Style, Cinematic Reveal.
  - Bold Pop, Clean Minimal, Neon Glow, Typewriter, Soft Shadow, Highlight, Gradient, Retro, Glass, Bubble, Creator Style, Podcast Style, Cinematic, Gaming Style, Viral Shorts, Minimal White, Yellow Creator, Documentary.
  - Custom `.ttf` / `.otf` / `.woff` / `.woff2` font upload support.
- **Real MP4 & Subtitle Export**:
  - Server-side background rendering with `@remotion/renderer` + FFmpeg audio synchronization (`1080p`, `720p`, `Original`; `9:16`, `16:9`, `1:1`, `Original`; `24/30/60 fps`) with live progress, ETA, cancel, retry, and MP4 download.
  - One-click **SRT**, **VTT**, and **JSON** project backup exports.

---

## Prerequisites (Windows)

1. **Node.js 20+** (verified on Node.js 24 LTS).
2. **FFmpeg & FFprobe** installed and on your `PATH`.
   - Quick install on Windows via Winget:
     ```powershell
     winget install Gyan.FFmpeg
     ```
   - Restart your terminal and verify:
     ```powershell
     ffmpeg -version
     ffprobe -version
     ```
3. **Speech Transcription API Key** (`NVIDIA_API_KEY` / `OPENAI_API_KEY`; all other editing, timeline, preview, and MP4 rendering features work offline without an API key).
   - **NVIDIA Build (`build.nvidia.com/openai/whisper-large-v3`)**: Set `NVIDIA_API_KEY=nvapi-...` (or put your `nvapi-...` key in `OPENAI_API_KEY=nvapi-...`) to automatically use NVIDIA Riva gRPC (`grpc.nvcf.nvidia.com:443`).
   - **OpenAI (`gpt-4o-transcribe` + `whisper-1`)**: Set `OPENAI_API_KEY=sk-...`.

---

## Setup & Installation

1. Install dependencies:
   ```powershell
   npm install
   ```

2. Create your `.env` file from `.env.example`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Open `.env` and set your OpenAI API key:
   ```env
   OPENAI_API_KEY=sk-your-key-here
   OPENAI_TRANSCRIPTION_MODEL=gpt-4o-transcribe
   OPENAI_ALIGNMENT_MODEL=whisper-1
   ```
   > **Security**: `OPENAI_API_KEY` is read exclusively by the Next.js server and background worker and is never exposed to the browser.

3. (Optional) Install Playwright Chromium if you plan to run browser E2E tests:
   ```powershell
   npx playwright install chromium
   ```

---

## Running Caption Studio

Start both the Next.js web workstation and the background processing worker with one command:

```powershell
npm run dev
```

Open **http://localhost:3000** in your browser.

To run the web server and worker in separate terminals:

```powershell
# Terminal 1 (Web App)
npm run dev:web

# Terminal 2 (Background Transcription & Render Worker)
npm run worker
```

For production build & start:

```powershell
npm run build
npm run start
```

---

## Keyboard Shortcuts

- `Space`: Play / Pause preview
- `Left` / `Right`: Seek ±1 second
- `Shift + Left` / `Shift + Right`: Fine seek ±0.1 second
- `Delete` / `Backspace`: Delete selected caption(s)
- `Ctrl + Z`: Undo
- `Ctrl + Shift + Z`: Redo
- `Ctrl + S`: Save project immediately

---

## Testing

```powershell
# Typecheck & Lint
npm run typecheck
npm run lint

# Unit & Integration tests (includes FFmpeg + Remotion MP4 render verification)
npm test

# End-to-End browser tests
npm run test:e2e
```

---

## Project Structure

```text
src/
  app/
    dashboard/           # Project dashboard page
    editor/[id]/         # Three-column video caption editor page
    api/                 # REST endpoints (projects, streaming upload/stream, jobs, exports)
  components/
    dashboard/           # Dashboard UI (create, import, rename, duplicate, delete)
    editor/              # LeftSidebar, RightSidebar, EditorWorkspace
    player/              # Remotion Player preview stage & transport controls
    timeline/            # Interactive drag/trim/snap/zoom timeline
    ui/                  # Design-system primitives & Toast provider
  features/
    animations/          # 20 deterministic animation evaluators
    captions/            # 18 presets, caption ops (split/merge), SRT/VTT/JSON exporters
    jobs/                # SQLite job queue repository
    projects/            # SQLite project repository
    rendering/           # Remotion Composition, CaptionRenderer, output dimensions
    transcription/       # Provider adapter, OpenAI client, Hinglish/Gujarati normalization, DP & acoustic alignment
  lib/
    database/            # Drizzle ORM + libSQL SQLite schema & auto-initialization
    ffmpeg/              # FFmpeg & FFprobe process wrappers
    storage/             # Safe path resolution, disk-space checks, IndexedDB recovery
    validation/          # Zod schemas
  remotion/              # Remotion entry point for worker rendering
  stores/                # Zustand editor state + Undo/Redo history
  types/                 # Shared TypeScript interfaces
worker/
  index.ts               # Persistent SQLite job queue worker
  processors/            # Transcription and Remotion+FFmpeg render job processors
```

---

## Troubleshooting

- **"OPENAI_API_KEY is not configured"**: Add `OPENAI_API_KEY=...` to `.env` and restart `npm run dev`.
- **"ffmpeg was not found on PATH"**: Install FFmpeg (`winget install Gyan.FFmpeg`) or set `FFMPEG_PATH` and `FFPROBE_PATH` in `.env`.
- **Render job stays "Queued"**: Make sure you ran `npm run dev` (which launches both `[web]` and `[worker]`) or run `npm run worker` in a second terminal.
- **Gujarati text renders as boxes during export**: Ensure internet access on first render so `Noto Sans Gujarati` loads, or upload a local Gujarati `.ttf` font (such as `NotoSansGujarati-Bold.ttf`) in the **Type** tab.
