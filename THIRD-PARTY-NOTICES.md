# NStudio third-party notices

NStudio v1.0 is made by n1r0ntv. It includes or downloads the open-source software and media listed below. Each one keeps its own licence. The full licence texts ship in `dist/`.

## Software

| Component | Licence | Licence file / source |
|---|---|---|
| FFmpeg (bundled build) | GPL v3 | `dist/ffmpeg-license.txt`. Source: https://ffmpeg.org/download.html |
| FFmpeg AAC encoder build | LGPL v2.1 | `dist/aac-licenses/ffmpeg/` |
| AAC / media helper | MPL 2.0 | `dist/aac-license.txt`, `dist/media-license.txt` |
| Transformers.js | Apache 2.0 | `dist/transformers-license.txt` |
| REA (reference editor code) | MIT, © 2026 morluto | `rea/LICENSE` |
| yt-dlp (optional importer, installed from PyPI on request) | Unlicense | https://github.com/yt-dlp/yt-dlp |
| Deno (optional runtime) | MIT | https://github.com/denoland/deno |

FFmpeg runs as a separate program. NStudio does not link to it. If you distribute NStudio with FFmpeg, include its licence and point people to its source code, as the GPL requires.

## Fonts

Anton, Barlow and Lilita One are used under the SIL Open Font License 1.1. See `dist/Anton-license.txt`, `dist/Barlow-license.txt` and `dist/Lilita-license.txt`.

## Media

- **Reaction sounds** (`dist/reactions36/`): every sound is CC0 1.0 from Freesound. The sources are listed in `dist/reactions36/credits.json`.
- **Bundled gameplay loops** (`dist/loops/`): CC BY 3.0. Each clip was trimmed, cropped and muted, and its creator is credited in `dist/loops/CREDITS.txt`.
- **Online gameplay catalogue** (`dist/gameplay.js`): the clips are downloaded on demand from their creators' pages and carry each creator's credit. Using them is subject to the creator's own terms.

## Trademarks

Minecraft, GTA, Fortnite, Rocket League, EA SPORTS FC, TikTok, Instagram, YouTube, Kick, Twitch and Buffer are trademarks of their owners. NStudio names them only to describe compatibility. It is not affiliated with or endorsed by any of them.
