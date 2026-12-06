using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

namespace MagicArchive.Editor
{
    // Human-authorized observation, not automatic gameplay validation.
    public static class MagicArchiveGameViewCapture
    {
        private static bool active, requested;
        private static double start;
        private static string folder, image, scene, id, captureAt;
        private static int frame, width, height;
        private static long previousSize = -1;
        private static int stableTicks;

        [Serializable] private class Receipt
        {
            public int schemaVersion = 1;
            public string origin = "local_unity_game_view", captureId, unityVersion, scenePath, capturedAt, sha256, graphics;
            public int requestedFrame, observedFrame, width, height;
            public long bytes;
            public bool missionAcceptance = false;
        }

        private static bool Ready() => EditorApplication.isPlaying && !EditorApplication.isPaused &&
            !EditorApplication.isCompiling && !EditorApplication.isUpdating && SystemInfo.graphicsDeviceType != GraphicsDeviceType.Null;
        private static void Stop()
        {
            active = false; requested = false;
            EditorApplication.update -= Tick;
            AssemblyReloadEvents.beforeAssemblyReload -= Stop;
            EditorApplication.playModeStateChanged -= PlayState;
        }
        private static void Unavailable(string reason)
        {
            Stop();
            Debug.LogWarning("MagicArchive capture unavailable: " + reason + " Partial file, if any, preserved.");
        }
        private static void PlayState(PlayModeStateChange state)
        {
            if (state != PlayModeStateChange.EnteredPlayMode) Unavailable("Play Mode changed.");
        }
        [MenuItem("MagicArchive/Game View/Capture next rendered frame")]
        public static void Begin()
        {
            if (active || !Ready()) { Debug.LogWarning("MagicArchive: enter unpaused Play Mode with graphics first; no capture started."); return; }
            scene = SceneManager.GetActiveScene().path;
            if (string.IsNullOrEmpty(scene)) { Debug.LogWarning("MagicArchive: saved active scene required."); return; }
            if (!EditorUtility.DisplayDialog("MagicArchive", "Capture a local Game View frame only. It may contain private game content. Select a private folder OUTSIDE the project, then focus Game View within 30 seconds.", "Continue", "Cancel")) return;
            var dest = EditorUtility.OpenFolderPanel("Private capture destination", "", "");
            if (string.IsNullOrEmpty(dest)) return;
            try
            {
                var project = Directory.GetParent(Application.dataPath).FullName.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                var full = Path.GetFullPath(dest).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                var comparison = Application.platform == RuntimePlatform.WindowsEditor ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
                if (string.Equals(full, project, comparison) || full.StartsWith(project + Path.DirectorySeparatorChar, comparison))
                { Debug.LogWarning("MagicArchive: choose a folder outside the project."); return; }
                for (var d = new DirectoryInfo(full); d != null; d = d.Parent)
                    if ((d.Attributes & FileAttributes.ReparsePoint) != 0) { Debug.LogWarning("MagicArchive: linked capture destination rejected."); return; }
                id = Guid.NewGuid().ToString("N"); folder = Path.Combine(full, "magicarchive-capture-" + id);
                if (Directory.Exists(folder)) return;
                Directory.CreateDirectory(folder);
                image = Path.Combine(folder, "game-view.png");
                start = EditorApplication.timeSinceStartup; active = true; requested = false; previousSize = -1; stableTicks = 0;
                EditorApplication.update += Tick;
                AssemblyReloadEvents.beforeAssemblyReload += Stop;
                EditorApplication.playModeStateChanged += PlayState;
            }
            catch { Unavailable("destination unavailable"); }
        }
        private static int ReadBE(byte[] b, int i) => (b[i] << 24) | (b[i+1] << 16) | (b[i+2] << 8) | b[i+3];
        private static void Tick()
        {
            if (!active) return;
            try
            {
                if (!Ready() || SceneManager.GetActiveScene().path != scene || EditorApplication.timeSinceStartup - start > 30)
                { Unavailable("conditions changed or timeout"); return; }
                if (!requested)
                {
                    var view = EditorWindow.focusedWindow;
                    if (view == null || view.GetType().Name != "GameView") return;
                    if (Screen.width <= 0 || Screen.height <= 0 || (long)Screen.width * Screen.height > 16777216)
                    { Unavailable("frame dimensions outside budget"); return; }
                    frame = Time.frameCount; width = Screen.width; height = Screen.height;
                    captureAt = DateTime.UtcNow.ToString("o"); requested = true;
                    ScreenCapture.CaptureScreenshot(image, 1);
                    return;
                }
                if (Screen.width != width || Screen.height != height) { Unavailable("resolution changed"); return; }
                if (!File.Exists(image)) return;
                var size = new FileInfo(image).Length;
                if (size > 64L * 1024 * 1024) { Unavailable("capture too large"); return; }
                if (size != previousSize) { previousSize = size; stableTicks = 0; return; }
                if (++stableTicks < 3 || size < 45 || Time.frameCount <= frame) return;
                byte[] bytes;
                using (var input = new FileStream(image, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (input.Length != size) return;
                    bytes = new byte[(int)size];
                    int offset = 0, n;
                    while (offset < bytes.Length && (n = input.Read(bytes, offset, bytes.Length-offset)) > 0) offset += n;
                    if (offset != bytes.Length) return;
                }
                if (!bytes.Take(8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10}) ||
                    ReadBE(bytes,8)!=13 || System.Text.Encoding.ASCII.GetString(bytes,12,4)!="IHDR" ||
                    ReadBE(bytes,16)!=width || ReadBE(bytes,20)!=height ||
                    !bytes.Skip(bytes.Length-12).SequenceEqual(new byte[]{0,0,0,0,73,69,78,68,174,66,96,130}))
                { Unavailable("PNG incomplete or dimensions differ"); return; }
                string hash;
                using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
                var receipt = new Receipt { captureId = id, unityVersion = Application.unityVersion, scenePath = scene,
                    capturedAt = captureAt, sha256 = hash, graphics = SystemInfo.graphicsDeviceType.ToString(),
                    requestedFrame = frame, observedFrame = Time.frameCount, width = width, height = height, bytes = size };
                using (var stream = new FileStream(Path.Combine(folder,"receipt.json"),FileMode.CreateNew,FileAccess.Write,FileShare.None))
                using (var writer = new StreamWriter(stream)) writer.Write(JsonUtility.ToJson(receipt,true));
                Stop(); Debug.Log("MagicArchive: local Game View capture and receipt saved.");
            }
            catch (IOException) { /* allow writer to finish until timeout */ }
            catch { Unavailable("capture or receipt failed"); }
        }
        [MenuItem("MagicArchive/Game View/Cancel capture")]
        public static void Cancel() { if (active) Unavailable("cancelled by user"); }
    }
}
