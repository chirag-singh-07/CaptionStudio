# Caption Studio

A self-hosted video caption editor with timed, editable captions, per-caption preset or custom pixel font sizes and draggable placement, a draggable timeline, live preview, style presets, animations, and SRT export.

## Requirements

- Node.js 18 or newer
- FFmpeg installed and available on `PATH`
- An OpenAI API key with access to audio transcription

## Run locally

In PowerShell, set the API key for the current terminal and start the app:

```powershell
$env:OPENAI_API_KEY = "your-api-key"
npm install
npm start
```

Open <http://localhost:3000>. Upload a video, select **Auto-transcribe**, move or trim caption blocks on the timeline, then render a captioned `.webm` video or export an `.srt` subtitle file. Themes include Bold Pop, Clean, Neon, Typewriter, Soft Shadow, Highlight, Gradient, Retro, Glass, and Bubble. Effects include pop, fade, slide, bounce, glitch, typewriter reveal, zoom, wipe, blur, and flicker.

The server extracts audio with FFmpeg and sends audio chunks of up to 20 minutes to OpenAI's `whisper-1` transcription endpoint. The API key stays on the server. Uploaded videos are limited to 500 MB; audio extraction and transcription require an internet connection.

Captions and design choices are held in the current browser session. Video rendering uses the browser's MediaRecorder support and runs in real time; the result is a `.webm` file with captions burned in.
