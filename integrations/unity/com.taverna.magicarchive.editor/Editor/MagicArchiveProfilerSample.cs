using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using Unity.Profiling;

namespace MagicArchive.Editor
{
    // Local human-invoked observation. Never starts Play Mode, enables the
    // global Profiler, modifies a scene or sends samples to any service.
    public static class MagicArchiveProfilerSample
    {
        private const int Samples = 120;
        private const int Capacity = 128;
        private const double TimeoutSeconds = 45;
        private static ProfilerRecorder mainThread, gc;
        private static bool collecting;
        private static int startFrame;
        private static double started;
        private static string startedUtc, contextJson, runId;
        private static Context context;

        [Serializable] private class Context
        {
            public string unityVersion, platform, scenePath, quality, graphics, gpu, cpu, renderPipeline;
            public int width, height, vSync, targetFrameRate, cpuCount, memoryMB;
            public float timeScale;
        }
        [Serializable] private class Report
        {
            public int schemaVersion = 1;
            public string origin = "local_unity_editor_play_mode";
            public string runId, startedUtc, endedUtc;
            public int sampleCount = Samples, frameDelta;
            public Context context;
            public long[] mainThreadNanoseconds, gcAllocatedBytes;
        }
        private static Context Observe()
        {
            var pipeline = UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
            return new Context {
                unityVersion = Application.unityVersion, platform = Application.platform.ToString(),
                scenePath = SceneManager.GetActiveScene().path,
                quality = QualitySettings.names[QualitySettings.GetQualityLevel()],
                graphics = SystemInfo.graphicsDeviceType.ToString(), gpu = SystemInfo.graphicsDeviceName,
                cpu = SystemInfo.processorType, renderPipeline = pipeline == null ? "builtin" : pipeline.GetType().FullName,
                width = Screen.width, height = Screen.height, vSync = QualitySettings.vSyncCount,
                targetFrameRate = Application.targetFrameRate, timeScale = Time.timeScale,
                cpuCount = SystemInfo.processorCount, memoryMB = SystemInfo.systemMemorySize
            };
        }
        private static void Stop()
        {
            collecting = false;
            EditorApplication.update -= Tick;
            EditorApplication.playModeStateChanged -= PlayState;
            AssemblyReloadEvents.beforeAssemblyReload -= Stop;
            mainThread.Dispose(); gc.Dispose();
            mainThread = default; gc = default;
        }
        private static void Unavailable(string reason)
        {
            Stop();
            Debug.LogWarning("MagicArchive profiler sample unavailable: " + reason);
        }
        private static void PlayState(PlayModeStateChange state)
        {
            if (state != PlayModeStateChange.EnteredPlayMode) Unavailable("Play Mode changed.");
        }
        [MenuItem("MagicArchive/Profiler/Collect 120 samples in Play Mode")]
        public static void Begin()
        {
            if (collecting) { Debug.LogWarning("MagicArchive profiler sample already running."); return; }
            if (!EditorApplication.isPlaying || EditorApplication.isPaused || EditorApplication.isCompiling)
            { Debug.LogWarning("MagicArchive: enter Play Mode manually, unpaused, before sampling."); return; }
            if (!EditorUtility.DisplayDialog("MagicArchive", "Collect a local, Editor-inclusive sample of Main Thread and GC allocations. No scene changes or uploads. The sample is not a Player build benchmark.", "Collect", "Cancel")) return;
            try
            {
                context = Observe();
                if (string.IsNullOrEmpty(context.scenePath)) { Debug.LogWarning("MagicArchive: a saved active scene is required."); return; }
                contextJson = JsonUtility.ToJson(context);
                mainThread = ProfilerRecorder.StartNew(ProfilerCategory.Internal, "Main Thread", Capacity);
                gc = ProfilerRecorder.StartNew(ProfilerCategory.Memory, "GC Allocated In Frame", Capacity);
                if (!mainThread.Valid || !gc.Valid ||
                    mainThread.UnitType.ToString() != "TimeNanoseconds" || gc.UnitType.ToString() != "Bytes")
                { Unavailable("required counters or units unavailable."); return; }
                runId = Guid.NewGuid().ToString("N");
                startedUtc = DateTime.UtcNow.ToString("o");
                started = EditorApplication.timeSinceStartup; startFrame = Time.frameCount;
                collecting = true;
                EditorApplication.update += Tick;
                EditorApplication.playModeStateChanged += PlayState;
                AssemblyReloadEvents.beforeAssemblyReload += Stop;
            }
            catch (Exception) { Unavailable("counter initialization failed."); }
        }
        private static void Tick()
        {
            if (!collecting) return;
            try
            {
                if (!EditorApplication.isPlaying || EditorApplication.isPaused || EditorApplication.isCompiling ||
                    !mainThread.Valid || !gc.Valid || JsonUtility.ToJson(Observe()) != contextJson)
                { Unavailable("observation conditions changed."); return; }
                if (EditorApplication.timeSinceStartup - started > TimeoutSeconds)
                { Unavailable("sample window timed out."); return; }
                int delta = Time.frameCount - startFrame;
                if (delta < Samples || mainThread.Count < Samples || gc.Count < Samples) return;
                mainThread.Stop(); gc.Stop();
                var m = mainThread.ToArray().Skip(mainThread.Count - Samples).Select(x => x.Value).ToArray();
                var g = gc.ToArray().Skip(gc.Count - Samples).Select(x => x.Value).ToArray();
                if (m.Length != Samples || g.Length != Samples || m.Any(x => x <= 0) || g.Any(x => x < 0))
                { Unavailable("incomplete or invalid counters."); return; }
                var report = new Report { runId = runId, startedUtc = startedUtc,
                    endedUtc = DateTime.UtcNow.ToString("o"), context = context, frameDelta = delta,
                    mainThreadNanoseconds = m, gcAllocatedBytes = g };
                Stop();
                var dest = EditorUtility.SaveFilePanel("Save private profiler observation", "", "magicarchive-profile-" + runId, "json");
                if (string.IsNullOrEmpty(dest)) return;
                // No overwrite, even if a file was created after the file picker.
                using (var stream = new FileStream(dest, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                using (var writer = new StreamWriter(stream)) writer.Write(JsonUtility.ToJson(report, true));
                Debug.Log("MagicArchive: local profiler observation saved.");
            }
            catch (Exception) { Unavailable("sampling or export failed."); }
        }
        [MenuItem("MagicArchive/Profiler/Cancel sample")]
        public static void Cancel()
        {
            if (collecting) Unavailable("cancelled by local user.");
        }
    }
}
