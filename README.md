<p align="center">
  <img src="dist/nstudio-profile.png" width="96" alt="NStudio logo">
</p>

<h1 align="center">NStudio</h1>
<p align="center"><b>v1.0 · MADE BY n1r0ntv</b></p>
<p align="center"><i>Made by a Clipper for a Clipper.</i></p>
<p align="center"><a href="https://discord.gg/N8Xb7F5Gm3"><b>Join the NStudio Discord</b></a> · suggestions, bug reports and help</p>
<p align="center">A free desktop video editor made for clippers, mainly Kick clippers.<br>Turn stream clips into Shorts, TikToks, Reels and X posts in minutes.<br>Everything runs on your own PC: nothing is uploaded unless you choose to publish.</p>

---

## What it does

- **Split-screen shorts in minutes.** Put your stream clip on top and gameplay underneath, in 9:16, 1:1, 4:5 or 16:9.
- **A real timeline.** Split, trim, delete left/right of the playhead (Q / W), reorder clips, frame-by-frame stepping, undo/redo, snapping, zoom with Ctrl+wheel and a right-click menu. Audio waveforms and video thumbnails are shown on the tracks.
- **Gameplay library.** Built-in gameplay (Minecraft, parkour, GTA, Fortnite, Rocket League, FC 27 and more) or your own file. The gameplay track can be split and parts hidden too.
- **Streamers.** Browse a Kick channel's clips and drop one straight into the editor.
- **Audio.** Music, detachable clip audio, extra audio tracks with fades and loops, volume per track, and a searchable library of reaction sounds.
- **Captions.** Automatic captions made on your PC (Whisper), editable, styled, with optional swear-word masking.
- **AI Studio.** Paste a long video link or drop a file. NStudio finds the best short clips, scores them, writes titles, hashtags and captions, can follow the speaker in 9:16, and sends any clip to the timeline.
- **Text and looks.** Headlines, banners, neon line, watermark, filters, transitions and safe-zone guides.
- **Export.** MP4 with audio, made in the browser. Optional publishing tools are included but never post anything on their own.
- **Projects.** Saved on your PC, with automatic recovery of your last edit.

## Getting started (Windows)

1. Download this repository (**Code → Download ZIP**) and extract the whole folder.
2. Double-click **`START-NSTUDIO.bat`**.
3. The first start installs anything missing (Python if needed, FFmpeg, yt-dlp, Deno) into the NStudio folder, then opens the editor at **http://localhost:8765/**.

Keep the launcher window open while you edit. Close it to stop NStudio.
Always use the same browser and the address `localhost:8765`, because that is where your projects are stored.

**Requirements:** Windows 10 or 11, a modern Chrome or Edge, and an internet connection for the first setup and for downloading clips. Python 3.11+ is installed locally by the launcher if you do not have it.

## Updates

NStudio updates itself. Every time you start it, the launcher:

- checks this repository for a newer version, downloads it, installs it and restarts;
- keeps your projects, media, AI models and settings exactly as they were (replaced files are backed up in `.nstudio-update-backup`);
- updates yt-dlp and NStudio's own Deno to their latest versions.

If you are offline it simply opens your current version.
To turn automatic updates off, set the environment variable `NSTUDIO_NO_UPDATE=1`.

## Keyboard shortcuts

| Action | Key |
|---|---|
| Play / pause | Space |
| Split at playhead | Ctrl+B |
| Delete left / right of playhead | Q / W |
| Delete selection | Delete |
| Undo / redo | Ctrl+Z / Ctrl+Y |
| Previous / next frame | Shift+Left / Shift+Right |
| Zoom timeline | Ctrl+wheel, Ctrl+= / Ctrl+- / Ctrl+0 |

All shortcuts can be changed in the editor under **Shortcuts**.

## Suggestions and bug reports

Join the **[NStudio Discord](https://discord.gg/N8Xb7F5Gm3)** to suggest features, report bugs and get help. Inside the app, the **REPORT A BUG** button at the top opens the same server.

## Privacy

NStudio runs a small server on your own computer (`localhost` only). Your videos, projects and captions stay on your PC. Clip downloads and publishing only happen when you start them. Only download videos you have the right to use.

## For developers

- The editor is plain HTML/JS in `dist/` (no build step). The local server is `local_server.py`.
- Tests: `python -m unittest discover -s tests -p "test_*.py"` and the Node checks in `tests/run-tests.bat`.
- Release a new version: `powershell -ExecutionPolicy Bypass -File packaging\publish-update.ps1 -Version 1.1 -Notes "What changed"`. It pushes to this repo; installed copies update from it. The installer (`NStudio-Setup.exe`) goes on the Releases page.
- Build the installer: `powershell -ExecutionPolicy Bypass -File packaging\build-installer.ps1` (writes `release\NStudio-Setup.exe`).

## Credits

Made by **n1r0ntv**. **The code is public to read, but it is not free to reuse:** you can use NStudio for free (including for videos you earn money from), but you may not sell, copy, redistribute, modify or rebrand it. See [LICENSE](LICENSE). Third-party components and media keep their own licences; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). NStudio is not affiliated with or endorsed by TikTok, Instagram, YouTube, Kick, Buffer or any game publisher.
