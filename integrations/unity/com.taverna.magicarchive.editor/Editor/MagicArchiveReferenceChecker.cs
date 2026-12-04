using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace MagicArchive.Editor
{
    public static class MagicArchiveReferenceChecker
    {
        private const string DefaultContractPath = "ProjectSettings/ColmeiaRequiredReferences.json";

        public static MagicArchiveReport ScanContracts(string contractPath = DefaultContractPath)
        {
            var report = new MagicArchiveReport
            {
                checkerId = "unity-editor-references",
                unityVersion = Application.unityVersion
            };
            report.limitations.Add("Read-only Editor inspection; runtime-assigned references in runtimeProperties are not flagged as missing.");

            if (!File.Exists(contractPath))
            {
                report.status = "not_executed";
                report.limitations.Add("Contract file not found: " + contractPath);
                return report;
            }

            var contractFile = JsonUtility.FromJson<MagicArchiveContractFile>(File.ReadAllText(contractPath));
            if (contractFile == null || contractFile.contracts == null)
            {
                report.status = "failed";
                report.findings.Add(new MagicArchiveFinding
                {
                    code = "CONTRACT_PARSE_ERROR",
                    severity = "error",
                    path = contractPath,
                    expected = "Valid MagicArchiveContractFile JSON",
                    observed = "Null or malformed JSON",
                    suggestion = "Fix ColmeiaRequiredReferences.json"
                });
                report.totalFindings = report.findings.Count;
                return report;
            }

            foreach (var entry in contractFile.contracts)
            {
                var targetPath = entry.assetPath;
                if (string.IsNullOrEmpty(targetPath) && !string.IsNullOrEmpty(entry.guid))
                {
                    targetPath = AssetDatabase.GUIDToAssetPath(entry.guid);
                }

                if (string.IsNullOrEmpty(targetPath) || !File.Exists(targetPath))
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_CONTRACT_ASSET",
                        severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                        path = targetPath ?? entry.guid ?? entry.id,
                        expected = "Target asset exists in AssetDatabase",
                        observed = "Missing asset",
                        suggestion = "Verify assetPath or GUID in contract"
                    });
                    continue;
                }

                var go = AssetDatabase.LoadAssetAtPath<GameObject>(targetPath);
                if (go == null)
                {
                    continue;
                }

                var missingCount = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(go);
                if (missingCount > 0)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_SCRIPT",
                        severity = "error",
                        path = targetPath,
                        expected = "0 missing scripts",
                        observed = missingCount + " missing script(s)",
                        suggestion = "Repair or remove missing MonoBehaviour script references"
                    });
                }

                if (!string.IsNullOrEmpty(entry.component))
                {
                    var comp = FindComponentByName(go, entry.component);
                    if (comp == null)
                    {
                        report.findings.Add(new MagicArchiveFinding
                        {
                            code = "MISSING_EXPECTED_COMPONENT",
                            severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                            path = targetPath,
                            expected = "Component " + entry.component,
                            observed = "Not attached",
                            suggestion = "Attach expected component or update contract"
                        });
                        continue;
                    }

                    InspectSerializedProperties(comp, entry, targetPath, report);
                }
            }

            ScanLoadedScenesReadOnly(report);
            report.totalFindings = report.findings.Count;
            report.status = report.totalFindings > 0 ? "failed" : "passed";
            return report;
        }

        private static Component FindComponentByName(GameObject go, string componentName)
        {
            foreach (var comp in go.GetComponentsInChildren<Component>(true))
            {
                if (comp != null && comp.GetType().Name == componentName)
                {
                    return comp;
                }
            }
            return null;
        }

        private static void InspectSerializedProperties(Component comp, MagicArchiveContractEntry entry, string path, MagicArchiveReport report)
        {
            var so = new SerializedObject(comp);
            foreach (var propName in entry.requiredProperties)
            {
                if (entry.runtimeProperties.Contains(propName) || entry.optionalProperties.Contains(propName))
                {
                    continue;
                }
                var prop = so.FindProperty(propName);
                if (prop == null)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_SERIALIZED_PROPERTY",
                        severity = "error",
                        path = path,
                        location = entry.component + "." + propName,
                        expected = "Serialized property " + propName,
                        observed = "Property not found",
                        suggestion = "Verify field name or mark as optional/runtime"
                    });
                }
                else if (prop.propertyType == SerializedPropertyType.ObjectReference && prop.objectReferenceValue == null)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "UNASSIGNED_REQUIRED_REFERENCE",
                        severity = "error",
                        path = path,
                        location = entry.component + "." + propName,
                        expected = "Non-null object reference",
                        observed = "null",
                        suggestion = "Assign required reference in prefab/scene"
                    });
                }
            }
        }

        private static void ScanLoadedScenesReadOnly(MagicArchiveReport report)
        {
            // Never opens or saves scenes automatically; inspects already loaded scenes only.
            for (var i = 0; i < SceneManager.sceneCount; i++)
            {
                var scene = SceneManager.GetSceneAt(i);
                if (!scene.isLoaded) continue;
                foreach (var root in scene.GetRootGameObjects())
                {
                    foreach (var tf in root.GetComponentsInChildren<Transform>(true))
                    {
                        var missing = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(tf.gameObject);
                        if (missing > 0)
                        {
                            report.findings.Add(new MagicArchiveFinding
                            {
                                code = "SCENE_MISSING_SCRIPT",
                                severity = "error",
                                path = scene.path,
                                location = tf.gameObject.name,
                                expected = "0 missing scripts",
                                observed = missing + " missing script(s)",
                                suggestion = "Repair missing script on scene GameObject"
                            });
                        }
                    }
                }
            }
            if (EditorSceneManager.GetActiveScene().isDirty)
            {
                report.limitations.Add("Active scene has unsaved changes; inspection performed read-only without saving.");
            }
        }
    }
}
