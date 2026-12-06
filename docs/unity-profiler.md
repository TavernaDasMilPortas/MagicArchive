# Local Unity profiler observations (P06, partial)

In an installed compatible Unity Editor, open a saved scene and manually enter unpaused Play Mode. Use **MagicArchive > Profiler > Collect 120 samples in Play Mode**. The menu observes the Main Thread and GC Allocated In Frame counters with explicit units, waits for sufficient samples, and stops on changes in observed conditions, play-mode change, reload, cancellation or timeout. Choose a private, new file for export. Missing/invalid counters do not generate a successful report. No automatic Play Mode start, scene changes, global Profiler enable, upload, or overwrite.

Use the same manually reproduced scenario and conditions for baseline and candidate; record each separately. Compare with:

`node scripts/compare-unity-profiles.mjs baseline.json candidate.json fixed-scenario BASELINE_GIT_SHA CANDIDATE_GIT_SHA`

The local comparison verifies schema, finite bounded counters, distinct observations, identical observed context, and hashes of both files. It reports medians, p95, extrema and differences, **not** acceptance or promotion. Git revisions and scenario are user declarations, not attested execution evidence. The counters are independent buffers; no frame-by-frame correlation is claimed. Editor measurements include Editor overhead. No source authentication or full hardware/environment equivalence is proven. Keep raw samples private.

API reference: https://docs.unity3d.com/2021.3/Documentation/ScriptReference/Unity.Profiling.ProfilerRecorder.html . This exporter has not been executed in a real Editor in CI. Game View capture, host binding, mission receipt and C11–C15/C27 evidence remain pending. No GPU availability is inferred from CPU/GC counters.

## Game View capture

During unpaused Play Mode on a saved scene, select **MagicArchive > Game View > Capture next rendered frame**, choose a private folder outside the project, then focus Game View within 30 seconds. The exporter requests a PNG through ScreenCapture, waits for a complete image of the observed resolution, and creates a hash-bound local receipt. It does not start Play Mode, save scenes, upload images or grant mission acceptance. Unavailable graphics, timeout, resolution/scene changes and invalid output leave no successful receipt. Editor API compatibility and real capture still require local validation.

Reference: https://docs.unity3d.com/2021.3/Documentation/ScriptReference/ScreenCapture.CaptureScreenshot.html .
