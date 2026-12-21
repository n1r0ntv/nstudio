# Timeline & media reliability update

Based on the Loading & Progress release. Both editions retain their platform-specific server settings.

- Preview selection now highlights the corresponding main, gameplay or timed caption track.
- Captions have their own blocks: select, double-click, edit text and source timing, drag, trim, split, delete, add manually, and undo/redo. Source times project onto the retained main timeline. Invalid or overlapping caption timings are rejected. Existing caption censoring remains in place.
- Extracted audio covers the entire original selected video span, including any silent tail. Its waveform is expanded and the source is kept muted to prevent doubled sound. Audio can be moved, trimmed, split and deleted independently.
- Clip blur uses an offscreen source surface with a resampling fallback when native canvas filtering is unavailable. Background blur uses the same approach. No overlay, caption or audio is blurred. Preview and export use the same footage renderer.
- Reduced repeated audio seeks, play requests and volume writes during redraw. Project storage and previous loading indicators remain intact.

This build retains the gameplay loops and device import fixes. Caption times follow the original source. Overlapping caption rows are unsupported.
