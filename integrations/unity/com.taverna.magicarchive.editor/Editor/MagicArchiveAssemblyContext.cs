using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Compilation;
using UnityEngine;

namespace MagicArchive.Editor
{
    public static class MagicArchiveAssemblyContext
    {
        [Serializable] private class Reference { public string root; public string path; }
        [Serializable] private class Context
        {
            public int schemaVersion = 1;
            public string origin = "unity_editor_export";
            public string unityVersion;
            public string assemblyName;
            public string asmdef;
            public string[] sources;
            public Reference[] references;
            public string[] defines;
            public string languageVersion;
            public bool allowUnsafe;
            public bool unsupportedOptions;
            public int omitted;
        }
        private static string RelativeWithin(string root, string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            var full = Path.GetFullPath(Path.IsPathRooted(path) ? path : Path.Combine(root, path));
            var prefix = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var comparison = Application.platform == RuntimePlatform.WindowsEditor ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            return full.StartsWith(prefix, comparison) ? full.Substring(prefix.Length).Replace('\\', '/') : null;
        }
        [MenuItem("MagicArchive/Export Roslyn context for selected script")]
        public static void ExportSelected()
        {
            if (EditorApplication.isCompiling || EditorApplication.isPlayingOrWillChangePlaymode || EditorApplication.isUpdating)
            { EditorUtility.DisplayDialog("MagicArchive", "Wait for an idle Editor. No context was exported.", "OK"); return; }
            var script = Selection.activeObject as MonoScript;
            if (script == null) { EditorUtility.DisplayDialog("MagicArchive", "Select a C# script first.", "OK"); return; }
            var scriptPath = AssetDatabase.GetAssetPath(script);
            var name = CompilationPipeline.GetAssemblyNameFromScriptPath(scriptPath);
            var asm = CompilationPipeline.GetAssemblies(AssembliesType.Editor)
                .FirstOrDefault(a => a.name == name || Path.GetFileNameWithoutExtension(a.outputPath) == Path.GetFileNameWithoutExtension(name));
            if (asm == null) { EditorUtility.DisplayDialog("MagicArchive", "Assembly is not available in the current Editor context.", "OK"); return; }
            var project = Directory.GetParent(Application.dataPath).FullName;
            var editor = EditorApplication.applicationContentsPath;
            var options = asm.compilerOptions;
            var context = new Context {
                unityVersion = Application.unityVersion, assemblyName = asm.name,
                defines = asm.defines ?? new string[0],
                languageVersion = string.IsNullOrEmpty(options.LanguageVersion) ? "default" : options.LanguageVersion,
                allowUnsafe = options.AllowUnsafeCode,
                unsupportedOptions = (options.ResponseFiles?.Length ?? 0) > 0 || (options.RoslynAnalyzerDllPaths?.Length ?? 0) > 0 || (options.AdditionalCompilerArguments?.Length ?? 0) > 0
            };
            var asmdef = CompilationPipeline.GetAssemblyDefinitionFilePathFromAssemblyName(asm.name);
            context.asmdef = RelativeWithin(project, asmdef);
            if (!string.IsNullOrEmpty(asmdef) && string.IsNullOrEmpty(context.asmdef)) context.omitted++;
            var sources = new List<string>();
            foreach (var path in asm.sourceFiles)
            {
                var rel = RelativeWithin(project, path);
                if (rel == null || sources.Count >= 1024) { context.omitted++; continue; }
                sources.Add(rel);
            }
            context.sources = sources.Distinct().OrderBy(p => p, StringComparer.Ordinal).ToArray();
            var refs = new List<Reference>();
            foreach (var path in asm.allReferences)
            {
                var p = RelativeWithin(project, path);
                // Editor references normally use absolute paths. Never interpret
                // an unresolved relative project path as an Editor file.
                var e = Path.IsPathRooted(path) ? RelativeWithin(editor, path) : null;
                if (refs.Count >= 256 || (p == null && e == null)) { context.omitted++; continue; }
                refs.Add(new Reference { root = p != null ? "project" : "editor", path = p ?? e });
            }
            context.references = refs.GroupBy(x => x.root + ":" + x.path).Select(g => g.First()).ToArray();
            var dest = EditorUtility.SaveFilePanel("Save local assembly context (private)", "", "magicarchive-roslyn-context", "json");
            if (string.IsNullOrEmpty(dest)) return;
            // Export only the requested manifest; do not save scenes, change
            // compilation settings or trigger a compile. No absolute paths.
            File.WriteAllText(dest, JsonUtility.ToJson(context, true));
        }
    }
}
