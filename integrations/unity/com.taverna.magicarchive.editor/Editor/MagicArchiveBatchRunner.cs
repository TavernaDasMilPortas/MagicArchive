using System;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace MagicArchive.Editor
{
    public static class MagicArchiveBatchRunner
    {
        public static void RunReferenceScan()
        {
            var contractPath = GetArg("-maContractPath", "ProjectSettings/ColmeiaRequiredReferences.json");
            var reportPath = GetArg("-maReportPath", "Temp/magicarchive-editor-report.json");
            var report = MagicArchiveReferenceChecker.ScanContracts(contractPath);
            Directory.CreateDirectory(Path.GetDirectoryName(reportPath) ?? "Temp");
            File.WriteAllText(reportPath, JsonUtility.ToJson(report, true));
            if (Application.isBatchMode)
            {
                EditorApplication.Exit(report.status == "failed" ? 2 : 0);
            }
        }

        public static void RunSelectedTests()
        {
            var reportPath = GetArg("-maReportPath", "Temp/magicarchive-utf-report.json");
            var report = new MagicArchiveReport
            {
                checkerId = "unity-editor-compile",
                status = EditorUtility.scriptCompilationFailed ? "failed" : "passed",
                unityVersion = Application.unityVersion
            };
            report.limitations.Add("Compile check only unless Unity Test Runner filter is explicitly wired in project.");
            Directory.CreateDirectory(Path.GetDirectoryName(reportPath) ?? "Temp");
            File.WriteAllText(reportPath, JsonUtility.ToJson(report, true));
            if (Application.isBatchMode)
            {
                EditorApplication.Exit(report.status == "failed" ? 2 : 0);
            }
        }

        private static string GetArg(string name, string fallback)
        {
            var args = Environment.GetCommandLineArgs();
            for (var i = 0; i < args.Length - 1; i++)
            {
                if (string.Equals(args[i], name, StringComparison.Ordinal))
                {
                    return args[i + 1];
                }
            }
            return fallback;
        }
    }
}
