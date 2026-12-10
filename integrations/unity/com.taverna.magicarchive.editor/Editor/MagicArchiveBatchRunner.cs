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
            var contractPath = GetArg("-maContractPath", string.Empty);
            var reportPath = GetArg("-maReportPath", "Temp/magicarchive-editor-report.json");
            var includeClosed = string.Equals(GetArg("-maIncludeClosedScenes", "false"), "true", StringComparison.OrdinalIgnoreCase);
            var report = MagicArchiveReferenceChecker.ScanContracts(contractPath, includeClosed);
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
                schemaVersion = 2,
                checkerId = GetArg("-maCheckerId", "unity-editor-compile"),
                status = EditorApplication.isCompiling || EditorApplication.isUpdating || EditorApplication.isPlayingOrWillChangePlaymode ? "not_executed" : EditorUtility.scriptCompilationFailed ? "failed" : "passed",
                unityVersion = Application.unityVersion,
                compileStateObserved = true,
                editorIdle = !EditorApplication.isCompiling && !EditorApplication.isUpdating && !EditorApplication.isPlayingOrWillChangePlaymode,
                testFilter = testFilter,
                testResultsXmlPath = testXmlPath
            };
            StampMetadata(report, report.checkerId);
            report.exitCode = report.status == "failed" ? 2 : report.status == "not_executed" ? 3 : 0;
            report.coverage.isCompleteProjectValidation = false;
            if (string.IsNullOrEmpty(testXmlPath))
            {
                report.limitations.Add("Compile check only unless Unity Test Runner XML filter is explicitly wired in project.");
                report.coverage.unexecutedChecks.Add("EditMode / PlayMode Unity Test Runner execution");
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
            report.schemaVersion = 2;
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
