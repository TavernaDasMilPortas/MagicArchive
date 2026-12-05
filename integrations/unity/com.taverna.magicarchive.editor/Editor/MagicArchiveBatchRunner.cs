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
            StampMetadata(report, GetArg("-maCheckerId", "unity-editor-references"));
            report.exitCode = report.status == "failed" ? 2 : 0;
            Directory.CreateDirectory(Path.GetDirectoryName(reportPath) ?? "Temp");
            File.WriteAllText(reportPath, JsonUtility.ToJson(report, true));
            if (Application.isBatchMode)
            {
                EditorApplication.Exit(report.exitCode);
            }
        }

        public static void RunSelectedTests()
        {
            var reportPath = GetArg("-maReportPath", "Temp/magicarchive-utf-report.json");
            var testFilter = GetArg("-maTestFilter", string.Empty);
            var testXmlPath = GetArg("-maTestResultsXml", string.Empty);
            var report = new MagicArchiveReport
            {
                checkerId = GetArg("-maCheckerId", "unity-editor-compile"),
                status = EditorUtility.scriptCompilationFailed ? "failed" : "passed",
                unityVersion = Application.unityVersion,
                testFilter = testFilter,
                testResultsXmlPath = testXmlPath
            };
            StampMetadata(report, report.checkerId);
            report.exitCode = report.status == "failed" ? 2 : 0;
            if (string.IsNullOrEmpty(testXmlPath))
            {
                report.limitations.Add("Compile check only unless Unity Test Runner XML filter is explicitly wired in project.");
            }
            Directory.CreateDirectory(Path.GetDirectoryName(reportPath) ?? "Temp");
            File.WriteAllText(reportPath, JsonUtility.ToJson(report, true));
            if (Application.isBatchMode)
            {
                EditorApplication.Exit(report.exitCode);
            }
        }

        private static void StampMetadata(MagicArchiveReport report, string defaultCheckerId)
        {
            report.schemaVersion = 1;
            report.checkerId = string.IsNullOrEmpty(report.checkerId) ? defaultCheckerId : report.checkerId;
            report.nonce = GetArg("-maNonce", string.Empty);
            report.revision = GetArg("-maRevision", string.Empty);
            report.fingerprint = GetArg("-maFingerprint", string.Empty);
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
