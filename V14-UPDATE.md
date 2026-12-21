# NStudio v14 — Create Post workspace

- Open Publish for the full-size workspace, with a desktop two-column layout and a responsive mobile layout.
- Preview TikTok, Instagram Reels and YouTube Shorts locally, with the real current edited timeline or a finished MP4. Playback, scrub, preview mute, approximate platform safe zones, account name (where connected), live description and hashtags. Platform UI is simulated and does not represent a real post.
- Use current edited video calls the existing MP4 export workflow with its progress dialog, preserving the entered description and selected destinations on success. Previewing the live edit does not render or post anything. Posting/sharing requires review of a finished MP4.
- Existing emoji, hashtag autocomplete, suggested descriptions and optional source credits preserved. PC uses existing Buffer connection and Publish now/Schedule; Web static build remains preview/export/manual sharing only. TikTok native draft disabled pending separate authorization. No API key in ZIP.
- Checks: headless Chromium decoded bundled MP4 and current editor playback on both builds, three layouts, live text, safe zone overlay, mute, switching/exit, mobile layout, mocked export handoff, mocked account state and schedule control; v13 UI smoke regressions passed. No actual social post, full MP4 encoding, Windows/iPhone or deployment tested.
