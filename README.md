# CLIPFORGE AI

Premium local video downloader and creation studio.

## Windows setup

1. Install Python 3.12+ and Node.js 20+.
2. Install FFmpeg and add its `bin` directory to `PATH`:
   - `winget install Gyan.FFmpeg`
   - Restart VS Code/PowerShell after installation.
3. Run:
   ```powershell
   .\setup.ps1
   ```
4. Start the backend and frontend:
   ```powershell
   .\start.ps1
   ```
5. Open `http://localhost:5173`.

The API runs at `http://127.0.0.1:8000` and documentation is at `/docs`.

## Features currently implemented

- Premium responsive React workspace with dark/light themes and working navigation.
- SQLite projects, media and processing jobs.
- Real yt-dlp URL analysis and downloads, MP4/MP3 output, cancellation and job history.
- Real local FFmpeg export workers.
- Uploads, project saving/loading and dashboard database counts.
- Editor shell with interactive navigation, project controls and timeline presentation.

## Processing notes

- Add only content you have permission to process.
- yt-dlp respects platform access controls and cannot bypass DRM or authentication restrictions.
- Processing concurrency is limited to two workers for 16GB CPU-only systems.
- Downloads and exports are stored under `data/`.

## GitHub and Vercel deployment

This repository builds the React/Vite frontend on Vercel. The FastAPI service uses yt-dlp, FFmpeg, local files, and SQLite, so it is **not deployed by Vercel's static frontend build**. Deploy the backend to a persistent Python host with FFmpeg installed, then set the Vercel project environment variable `VITE_API_URL` to that backend's HTTPS origin and allow the Vercel domain in the backend CORS configuration.

Vercel settings are configured in `vercel.json`; the production build is `npm run build` and output directory is `dist`.

Do not commit `.venv`, `node_modules`, local database files, `.env`, or downloaded/uploaded media. These are excluded by `.gitignore`.
