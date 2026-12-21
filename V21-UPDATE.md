# NStudio v21 — Preview-first layout

- Phone editor opens with an aspect-correct large preview, transport and scrollable timeline, plus fixed bottom tools. Timeline button toggles a track-focused view; Big preview returns to the large canvas. Editing controls keep a live canvas, while browsing opens a full tools view. Back to editing restores the workspace. All 18 existing sections remain reachable.
- Desktop: narrower tool rail, larger centre workspace, collapsible inspector and tool rail, adjustable timeline panel height, full-width timeline and timestamp ruler. Enlarge and fullscreen remain available.
- Existing wheel, touch pinch, slider, selection, reset, export and publishing logic preserved. No provider or renderer changes.
- Browser tests: both builds passed responsive layouts (320x568, 375x667, 393x852, 430x932 and 1440x900), tool navigation, timeline focus and panel toggles. Default 9:16 preview at 393x852: approximately 255x454 CSS px. Existing v20 touch and v17 editor regression tests passed in both. Physical iPhone Safari/Windows, full export and live providers were not tested.
