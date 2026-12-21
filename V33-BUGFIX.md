# NStudio v33 - bug fixes

20 December 2026. Same features as v33; start with `START-NSTUDIO.bat` as before. Originals of every changed file are in `_backup_v33_before_bugfix/`.

## Fixed
1. **Tests no longer overwrite your AI Clips history.** `longform.HISTORY` was fixed to the real `.nstudio-longform/history.json` at import, so tests that moved `WORK` to a temporary folder still wrote the real file. The history path now follows `WORK`, and `test_delete_guards_and_cascades` patches `WORK`. (A video whose entry was already lost comes back as "Imported video <date>" on start; its old title and clips cannot be recovered.)
2. **One NStudio per port.** On Windows the server now binds exclusively (`SO_EXCLUSIVEADDRUSE`), so a second copy can no longer silently share port 8765. If NStudio is already running on 8765, the launcher opens it instead of starting an empty editor on 8766. If another program holds 8765, the console warns that projects saved on 8765 are not shown.
3. **Long-video uploads that need converting run in the background.** MKV/MOV/WebM uploads return a job right away and the AI Clips panel polls it ("Converting to MP4…"), instead of holding the upload request open for the whole remux/transcode. Leftover `<id>.upload.*` files are deleted at startup. MP4 uploads behave as before.
4. **Follow-cam scope bug.** In `manual-editor.js` the `finally` block read `follow`, which was out of scope and resolved to the "Follow text" button. It is now declared before `try`.
5. **AI tools install has its own lock**, so it no longer blocks gameplay/music downloads with "Another gameplay download is running".
6. **Tests repaired.** `isolated_ui_test.py` had a JavaScript `&&` (syntax error). `gameplay-source-test.cjs` mock now has `window` and reads error text from child elements. New `tests/test_v33_fixes.py` covers fixes 1, 2, 3 and 5. New `tests/run-tests.bat` runs the unit and Node tests.

Item 7 of the review (Effects reset during export) was a false alarm: the shared reset already returns while `busy`.

## Validation
- 116 Python unit tests: all pass except one that needs OpenCV, which wasn't installed in the review environment (`TrackingOffset`). Node tests: speech, gameplay (PC and Web), Kick feed pass.
- Server smoke test: a second launch detects the running editor and exits; a non-MP4 upload returns a running job and a failed conversion leaves no files.
- Playwright UI tests, native Windows and a real long MKV conversion were not run.
