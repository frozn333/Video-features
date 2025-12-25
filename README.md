# Video Toolbox (MP4 → GIF / MP4 → MP3)

Professional, offline-first media conversion in the browser.

- **MP4 → GIF** (FFmpeg.wasm)
- **MP4 → MP3** (FFmpeg.wasm)
- **Batch mode**: select multiple files and process them as a queue
- **Trim controls**: start + duration (and additional advanced options)

## Requirements

- **Node.js (LTS recommended)** + **npm**

## Install

From the project root:

```bash
npm install
```

## Run (development)

Start the frontend:

```bash
npm run dev
```

Open the URL printed in the terminal (usually `http://localhost:5173`).

## Optional: run the server

This repo includes a small Express server (`server.js`) mainly for health checks / future expansion.

```bash
npm run server
```

Then visit `http://localhost:3001/health`.

## How it works

This app uses **FFmpeg.wasm** in the browser. The first conversion may take longer because FFmpeg core assets must be loaded.

The Vite dev server is configured with:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

These headers enable `SharedArrayBuffer`, which improves FFmpeg.wasm performance.

## Usage

1. Pick a tool from the top navigation.
2. (Optional) Set trim:
   - **Start**: seconds, `mm:ss`, or `hh:mm:ss`
   - **Duration**: seconds
   - Use **Show advanced** for additional options (e.g. end time, GIF quality controls).
3. Click **Select Source** and choose one or more files.
4. Click **Generate Asset**.

## Troubleshooting

- **Blank / stuck conversions**: refresh the page and try again. The first load of FFmpeg can be slow.
- **`SharedArrayBuffer` errors**: ensure you are using the Vite dev server (not opening `index.html` directly) and restart `npm run dev`.
- **Windows line ending warnings (CRLF/LF)**: safe to ignore; Git is just warning about line ending normalization.

## Scripts

- `npm run dev`: start Vite dev server
- `npm run build`: production build
- `npm run preview`: preview production build locally
- `npm run lint`: run ESLint
- `npm run server`: run the optional Express server (`server.js`)
