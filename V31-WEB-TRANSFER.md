# NStudio v31 → Web edition transfer notes
Prepared 17 December 2026 for ChatGPT Work (NStudio Web). Apply to the Web edition's own source.

## Layout to transfer
1. **Top tabs instead of a rail.** `#topTabs` in the header with text tabs (Media · Text · Audio · Effects · AI Studio · Export); active tab gets a 2px blue underline (`::after`). `pages` stays the id→label map; add a `topTabs` array `[[tabId, label, [pageIds]]]` and a `pageTab` lookup. `tab(id)` still toggles `hidden` on every page, then highlights the parent top tab and shows only that tab's chips.
2. **Sub-nav chips.** `#tabs` becomes a chip row (`.subChip`, pill buttons) under the left panel header; chips carry `dataset.top` and are hidden unless they belong to the active top tab.
3. **Left panel** `#leftPanel` (320px): a **quick-start card** with two tiles (Main video → file picker, Gameplay → Gameplay page), a Swap button, a ratio button; tiles show the loaded file names and turn solid blue when loaded. Then the chips, then `#tools` which starts below the card via `--left-top` (set by a ResizeObserver on `#leftPanel`).
4. **Grid**: `main { grid-template-columns: var(--left) minmax(0,1fr) var(--inspector-w,0px); grid-template-rows: 40px minmax(160px,1fr) 52px 34px <timeline-height> 26px }`; `article{display:contents}`; `#leftPanel` at `1/1/2/2` (align-self start, z-index 2), `#tools` at `1/1/5/2`, stage/transport/selection in column 2, timeline `5/1/6/-1`.
5. **Contextual inspector**: `tab()` adds `main.contextInspector` for `clipEdit`; then `--inspector-w:360px` and `#tools` moves to `1/3/5/4`. Wrap `clearSelection` so that when nothing is selected it calls `openTopTab('media')`.
6. **Full-width pages** (`main.fullWidth` for Streamers/Publish/Published): `--inspector-w:0`, hide `article`, `#tools` spans `1/1/6/4`.
7. **Bigger timeline**: `--lane:40px`, 12px bold labels, 4px drag bars, 2px playhead with a 12px head, `clamp(220px,30vh,320px)` panel height.
8. **Phone**: hide `#topTabs`; `#leftPanel` becomes a compact strip (tiles 64px tall, horizontal, no titles, no Swap/ratio) above the chips and dock; `#tools` is the tools sheet (`toolsOpen`). Stage 42vh.
9. **Gameplay default**: destination always defaults to Secondary; if gameplay is added with no main clip, keep it in `pendingSecondaryGameplay` and place it on Secondary from `load()` when the main clip arrives.

## Bug fixes to transfer
- Same list as V30-WEB-TRANSFER.md (matchAudio guard, thunked draw/mix handlers, Space on summary, drop guard, project restore via seek, search re-filter, caption selection kept on refused delete, shared `--track-label`).

## Do not transfer
- DPAPI credentials, launcher, yt-dlp/FFmpeg installer, localhost server, local AI (torch/diffusers) — PC-only. Keep the Web edition independent of the PC.
