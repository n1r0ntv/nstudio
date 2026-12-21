# v23 — Fresh Kick clip feed

- Newest mode uses the channel-ID chronological endpoint used by current yt-dlp, with the original slug endpoint as a chronological compatibility fallback. Manual refresh and the existing three-minute automatic refresh bypass the feed cache. Search and filter changes also start fresh.
- Follow cursors on empty pages; handle both current nested and older response formats, deduplicate public clips and sort by their creation dates. Never present popularity-ranked clips as the newest feed. Most viewed remains an explicit sort option.
- On failed refresh, previous results are marked not refreshed; a confirmed empty feed clears the list. Ignore responses invalidated by a new search or reset. Read current playback_url as well as older media URL fields.
- PC retains the Windows importer fallback; no new services, accounts or paid API required.

Verified: offline feed tests and isolated Chromium refresh-button tests on both editions, 25 Python tests passed (one Windows-specific skip). Live Kick access could not be tested because this environment cannot resolve kick.com. The newer endpoint's availability and CORS on the actual hosted website/iPhone remain unverified. No change to export, media processing or publishing. No live deployment.
