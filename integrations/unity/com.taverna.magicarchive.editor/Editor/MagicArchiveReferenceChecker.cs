using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace MagicArchive.Editor
{
    public static class MagicArchiveReferenceChecker
    {
        public const string PrimaryContractPath = "ProjectSettings/MagicArchiveRequiredReferences.json";
        public const string LegacyContractPath = "ProjectSettings/ColmeiaRequiredReferences.json";

        public static string ResolveDefaultContractPath()
        {
            if (File.Exists(PrimaryContractPath)) return PrimaryContractPath;
            if (File.Exists(LegacyContractPath)) return LegacyContractPath;
            return PrimaryContractPath;
        }

        public static MagicArchiveReport ScanContracts(string contractPath = null, bool includeClosedScenes = false)
        {
            var resolvedPath = string.IsNullOrEmpty(contractPath) ? ResolveDefaultContractPath() : contractPath;
            var report = new MagicArchiveReport
            {
                schemaVersion = 2,
                checkerId = "unity-editor-references",
                unityVersion = Application.unityVersion
            };
            report.limitations.Add("Read-only Editor inspection; runtime-initialized fields (runtime_initialized / runtimeProperties) and optional fields are not flagged as missing.");

            if (!File.Exists(resolvedPath))
            {
                report.status = "not_executed";
                report.limitations.Add("Contract file not found: " + resolvedPath);
                report.coverage.unexecutedChecks.Add("Contract inspection (no contract JSON file found)");
                return report;
            }

            var contractFile = JsonUtility.FromJson<MagicArchiveContractFile>(File.ReadAllText(resolvedPath));
            var hasContracts = contractFile != null && contractFile.contracts != null && contractFile.contracts.Count > 0;
            var hasRules = contractFile != null && contractFile.rules != null && contractFile.rules.Count > 0;
            if (contractFile == null || (!hasContracts && !hasRules))
            {
                report.status = "failed";
                report.findings.Add(new MagicArchiveFinding
                {
                    code = "CONTRACT_PARSE_ERROR",
                    severity = "error",
                    path = resolvedPath,
                    expected = "Valid MagicArchiveContractFile JSON with contracts[] or rules[]",
                    observed = "Null, malformed or empty JSON",
                    suggestion = "Fix " + resolvedPath
                });
                report.totalFindings = report.findings.Count;
                return report;
            }

            var normalizedEntries = NormalizeContractEntries(contractFile);
            var resolvedTypes = new Dictionary<string, Type>();

            foreach (var entry in normalizedEntries)
            {
                report.coverage.appliedContracts.Add(string.IsNullOrEmpty(entry.id) ? entry.component : entry.id);
                if (string.IsNullOrEmpty(entry.component)) continue;

                var typeRes = ResolveComponentType(entry.component);
                if (typeRes.IsAmbiguous)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "AMBIGUOUS_COMPONENT_TYPE",
                        severity = "error",
                        path = resolvedPath,
                        location = entry.component,
                        expected = "Namespace-qualified component name",
                        observed = "Multiple matching types: " + string.Join(", ", typeRes.Candidates.Select(t => t.FullName)),
                        suggestion = "Use full namespace-qualified type name in contract"
                    });
                    continue;
                }
                if (typeRes.ResolvedType == null)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "UNKNOWN_COMPONENT_TYPE",
                        severity = "error",
                        path = resolvedPath,
                        location = entry.component,
                        expected = "Loaded Unity component type " + entry.component,
                        observed = "Type not found in loaded assemblies",
                        suggestion = "Check script compilation and component type name"
                    });
                    continue;
                }
                resolvedTypes[entry.id ?? entry.component] = typeRes.ResolvedType;
            }

            // 1. Targeted prefab / asset contracts
            foreach (var entry in normalizedEntries)
            {
                var targetPath = entry.assetPath;
                if (string.IsNullOrEmpty(targetPath) && !string.IsNullOrEmpty(entry.guid))
                {
                    targetPath = AssetDatabase.GUIDToAssetPath(entry.guid);
                }

                if (string.IsNullOrEmpty(targetPath))
                {
                    continue; // Global type rule evaluated across prefabs and scenes below
                }

                if (!File.Exists(targetPath))
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_CONTRACT_ASSET",
                        severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                        path = targetPath,
                        expected = "Target asset exists in AssetDatabase",
                        observed = "Missing asset",
                        suggestion = "Verify assetPath or GUID in contract"
                    });
                    continue;
                }

                RecordExaminedAsset(report, targetPath);
                var go = AssetDatabase.LoadAssetAtPath<GameObject>(targetPath);
                if (go == null) continue;

                CheckMissingScripts(go, targetPath, report);

                if (resolvedTypes.TryGetValue(entry.id ?? entry.component, out var expectedType))
                {
                    var matchingComps = FindAssignableComponents(go, expectedType);
                    if (matchingComps.Count == 0)
                    {
                        report.findings.Add(new MagicArchiveFinding
                        {
                            code = "MISSING_EXPECTED_COMPONENT",
                            severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                            path = targetPath,
                            expected = "Component assignable to " + expectedType.FullName,
                            observed = "Not attached",
                            suggestion = "Attach expected component (or derived subclass) or update contract"
                        });
                        continue;
                    }

                    foreach (var comp in matchingComps)
                    {
                        InspectComponentInvariants(comp, entry, targetPath, report);
                    }
                }
            }

            // 2. Global rules (without explicit assetPath) across all prefabs under Assets/
            var globalEntries = normalizedEntries.Where(e => string.IsNullOrEmpty(e.assetPath) && string.IsNullOrEmpty(e.guid)).ToList();
            if (globalEntries.Count > 0)
            {
                var prefabGuids = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" });
                foreach (var pGuid in prefabGuids)
                {
                    var pPath = AssetDatabase.GUIDToAssetPath(pGuid);
                    RecordExaminedAsset(report, pPath);
                    var prefabGo = AssetDatabase.LoadAssetAtPath<GameObject>(pPath);
                    if (prefabGo == null) continue;
                    CheckMissingScripts(prefabGo, pPath, report);

                    foreach (var entry in globalEntries)
                    {
                        if (!resolvedTypes.TryGetValue(entry.id ?? entry.component, out var expectedType)) continue;
                        var matches = FindAssignableComponents(prefabGo, expectedType);
                        foreach (var comp in matches)
                        {
                            InspectComponentInvariants(comp, entry, pPath, report);
                        }
                    }
                }
            }

            // 3. Open loaded scenes (and optionally closed scenes ONLY when authorized)
            ScanLoadedScenesReadOnly(globalEntries, resolvedTypes, report);

            if (includeClosedScenes)
            {
                ScanClosedScenesReadOnly(globalEntries, resolvedTypes, report);
            }
            else
            {
                var allSceneGuids = AssetDatabase.FindAssets("t:Scene", new[] { "Assets" });
                foreach (var sGuid in allSceneGuids)
                {
                    var sPath = AssetDatabase.GUIDToAssetPath(sGuid);
                    if (!report.coverage.openScenesExamined.Contains(sPath))
                    {
                        report.coverage.ignoredFiles.Add(sPath);
                    }
                }
                report.coverage.unexecutedChecks.Add("Closed scene inspection (not authorized; pass -maIncludeClosedScenes true to inspect read-only)");
            }

            report.coverage.unexecutedChecks.Add("C# compilation, EditMode tests, PlayMode tests and playtest (run separately)");
            report.coverage.isCompleteProjectValidation = false;

            report.totalFindings = report.findings.Count;
            report.status = report.totalFindings > 0 ? "failed" : "passed";
            return report;
        }

        private static List<MagicArchiveContractEntry> NormalizeContractEntries(MagicArchiveContractFile file)
        {
            var result = new List<MagicArchiveContractEntry>();
            if (file.contracts != null)
            {
                foreach (var c in file.contracts)
                {
                    if (c == null) continue;
                    if ((c.invariants == null || c.invariants.Count == 0) && c.requiredProperties != null)
                    {
                        c.invariants = new List<MagicArchivePropertyInvariant>();
                        foreach (var prop in c.requiredProperties)
                        {
                            c.invariants.Add(new MagicArchivePropertyInvariant
                            {
                                kind = "required_reference",
                                property = prop,
                                bindingMode = c.runtimeProperties != null && c.runtimeProperties.Contains(prop)
                                    ? "runtime_initialized"
                                    : c.optionalProperties != null && c.optionalProperties.Contains(prop)
                                    ? "optional"
                                    : "inspector_required"
                            });
                        }
                    }
                    result.Add(c);
                }
            }
            if (file.rules != null)
            {
                for (var i = 0; i < file.rules.Count; i++)
                {
                    var r = file.rules[i];
                    if (r == null) continue;
                    var inferredKind = !string.IsNullOrEmpty(r.kind)
                        ? r.kind
                        : (!string.IsNullOrEmpty(r.reason) && r.reason.Contains("[0]") ? "collection_non_empty" : "required_reference");
                    var mode = string.IsNullOrEmpty(r.bindingMode) ? "inspector_required" : r.bindingMode;
                    var entry = new MagicArchiveContractEntry
                    {
                        id = string.IsNullOrEmpty(r.id) ? "rule-" + i : r.id,
                        component = r.type,
                        assetPath = r.assetPath,
                        guid = r.guid,
                        scene = r.scene,
                        severity = string.IsNullOrEmpty(r.severity) ? "error" : r.severity
                    };
                    entry.invariants.Add(new MagicArchivePropertyInvariant
                    {
                        kind = inferredKind,
                        property = r.property,
                        bindingMode = mode,
                        minLength = r.minLength > 0 ? r.minLength : 1,
                        allowNullElements = r.allowNullElements,
                        whenProperty = r.whenProperty,
                        whenEquals = r.whenEquals,
                        allowedValues = r.allowedValues ?? new List<string>(),
                        reason = r.reason
                    });
                    result.Add(entry);
                }
            }
            return result;
        }

        private struct TypeResolutionResult
        {
            public Type ResolvedType;
            public bool IsAmbiguous;
            public List<Type> Candidates;
        }

        private static TypeResolutionResult ResolveComponentType(string typeName)
        {
            var allTypes = AppDomain.CurrentDomain.GetAssemblies()
                .SelectMany(asm =>
                {
                    try { return asm.GetTypes(); }
                    catch { return Array.Empty<Type>(); }
                })
                .Where(t => typeof(Component).IsAssignableFrom(t) && !t.IsAbstract)
                .ToList();

            if (typeName.Contains("."))
            {
                var exact = allTypes.Where(t => string.Equals(t.FullName, typeName, StringComparison.Ordinal)).ToList();
                return new TypeResolutionResult
                {
                    ResolvedType = exact.FirstOrDefault(),
                    IsAmbiguous = exact.Count > 1,
                    Candidates = exact
                };
            }

            var bySimple = allTypes.Where(t => string.Equals(t.Name, typeName, StringComparison.Ordinal)).ToList();
            return new TypeResolutionResult
            {
                ResolvedType = bySimple.Count == 1 ? bySimple[0] : null,
                IsAmbiguous = bySimple.Count > 1,
                Candidates = bySimple
            };
        }

        private static List<Component> FindAssignableComponents(GameObject go, Type expectedType)
        {
            var found = new List<Component>();
            foreach (var comp in go.GetComponentsInChildren<Component>(true))
            {
                if (comp != null && expectedType.IsAssignableFrom(comp.GetType()))
                {
                    found.Add(comp);
                }
            }
            return found;
        }

        private static void RecordExaminedAsset(MagicArchiveReport report, string path)
        {
            if (!report.coverage.examinedAssets.Contains(path)) report.coverage.examinedAssets.Add(path);
            if (path.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase) && !report.coverage.examinedPrefabs.Contains(path))
            {
                report.coverage.examinedPrefabs.Add(path);
            }
        }

        private static void CheckMissingScripts(GameObject go, string path, MagicArchiveReport report)
        {
            foreach (var tf in go.GetComponentsInChildren<Transform>(true))
            {
                var missingCount = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(tf.gameObject);
                if (missingCount > 0)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_SCRIPT",
                        severity = "error",
                        path = path,
                        location = tf.gameObject.name,
                        expected = "0 missing scripts",
                        observed = missingCount + " missing script(s)",
                        suggestion = "Repair or remove missing MonoBehaviour script references"
                    });
                }
            }
        }

        private static void InspectComponentInvariants(Component comp, MagicArchiveContractEntry entry, string path, MagicArchiveReport report)
        {
            var actualTypeName = comp.GetType().FullName;
            if (!report.coverage.evaluatedComponents.Contains(actualTypeName))
            {
                report.coverage.evaluatedComponents.Add(actualTypeName);
            }

            var so = new SerializedObject(comp);
            foreach (var inv in entry.invariants)
            {
                if (inv == null || string.IsNullOrEmpty(inv.property)) continue;
                var propKey = actualTypeName + "." + inv.property;
                if (!report.coverage.evaluatedProperties.Contains(propKey))
                {
                    report.coverage.evaluatedProperties.Add(propKey);
                }

                if (inv.bindingMode == "runtime_initialized" || inv.bindingMode == "optional"
                    || entry.runtimeProperties.Contains(inv.property) || entry.optionalProperties.Contains(inv.property))
                {
                    continue;
                }

                if (inv.kind == "conditional_requirement" && !string.IsNullOrEmpty(inv.whenProperty))
                {
                    var condProp = so.FindProperty(inv.whenProperty);
                    if (condProp == null || !MatchesCondition(condProp, inv.whenEquals))
                    {
                        continue;
                    }
                }

                var prop = so.FindProperty(inv.property);
                if (prop == null)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "MISSING_SERIALIZED_PROPERTY",
                        severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                        path = path,
                        location = comp.gameObject.name + ":" + actualTypeName + "." + inv.property,
                        expected = "Serialized property " + inv.property,
                        observed = "Property not found",
                        suggestion = "Verify field name or mark as optional/runtime_initialized"
                    });
                    continue;
                }

                if (inv.kind == "collection_non_empty" || inv.kind == "required_elements" || prop.isArray && prop.propertyType != SerializedPropertyType.String)
                {
                    var requiredLen = inv.minLength > 0 ? inv.minLength : 1;
                    if (!prop.isArray || prop.arraySize < requiredLen)
                    {
                        report.findings.Add(new MagicArchiveFinding
                        {
                            code = "EMPTY_OR_SHORT_COLLECTION",
                            severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                            path = path,
                            location = comp.gameObject.name + ":" + actualTypeName + "." + inv.property,
                            expected = "Collection length >= " + requiredLen + (string.IsNullOrEmpty(inv.reason) ? "" : " (" + inv.reason + ")"),
                            observed = prop.isArray ? "arraySize=" + prop.arraySize : "Not an array/list",
                            suggestion = "Populate required collection elements in Inspector"
                        });
                    }
                    else if (!inv.allowNullElements)
                    {
                        for (var idx = 0; idx < prop.arraySize; idx++)
                        {
                            var elem = prop.GetArrayElementAtIndex(idx);
                            if (elem.propertyType == SerializedPropertyType.ObjectReference && elem.objectReferenceValue == null)
                            {
                                report.findings.Add(new MagicArchiveFinding
                                {
                                    code = "NULL_COLLECTION_ELEMENT",
                                    severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                                    path = path,
                                    location = comp.gameObject.name + ":" + actualTypeName + "." + inv.property + "[" + idx + "]",
                                    expected = "Non-null object reference element",
                                    observed = "null at index " + idx,
                                    suggestion = "Assign valid reference to collection slot " + idx
                                });
                            }
                        }
                    }
                    continue;
                }

                if (inv.kind == "valid_value")
                {
                    ValidateScalarInvariant(prop, inv, comp, actualTypeName, path, entry.severity, report);
                    continue;
                }

                if (prop.propertyType == SerializedPropertyType.ObjectReference && prop.objectReferenceValue == null)
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "UNASSIGNED_REQUIRED_REFERENCE",
                        severity = string.IsNullOrEmpty(entry.severity) ? "error" : entry.severity,
                        path = path,
                        location = comp.gameObject.name + ":" + actualTypeName + "." + inv.property,
                        expected = "Non-null object reference" + (string.IsNullOrEmpty(inv.reason) ? "" : " (" + inv.reason + ")"),
                        observed = "null",
                        suggestion = "Assign required reference in prefab/scene"
                    });
                }
            }
        }

        private static bool MatchesCondition(SerializedProperty prop, string expected)
        {
            if (prop.propertyType == SerializedPropertyType.Boolean)
            {
                return string.Equals(prop.boolValue ? "true" : "false", expected, StringComparison.OrdinalIgnoreCase);
            }
            if (prop.propertyType == SerializedPropertyType.Integer)
            {
                return prop.intValue.ToString() == expected;
            }
            if (prop.propertyType == SerializedPropertyType.Enum)
            {
                return prop.enumDisplayNames != null && prop.enumValueIndex >= 0 && prop.enumValueIndex < prop.enumDisplayNames.Length
                    && string.Equals(prop.enumDisplayNames[prop.enumValueIndex], expected, StringComparison.OrdinalIgnoreCase);
            }
            return string.Equals(prop.stringValue, expected, StringComparison.Ordinal);
        }

        private static void ValidateScalarInvariant(SerializedProperty prop, MagicArchivePropertyInvariant inv, Component comp, string actualTypeName, string path, string severity, MagicArchiveReport report)
        {
            if (prop.propertyType == SerializedPropertyType.Integer || prop.propertyType == SerializedPropertyType.Float)
            {
                var val = prop.propertyType == SerializedPropertyType.Integer ? prop.intValue : prop.floatValue;
                if ((inv.hasMinValue && val < inv.minValue) || (inv.hasMaxValue && val > inv.maxValue))
                {
                    report.findings.Add(new MagicArchiveFinding
                    {
                        code = "INVALID_PROPERTY_VALUE",
                        severity = string.IsNullOrEmpty(severity) ? "error" : severity,
                        path = path,
                        location = comp.gameObject.name + ":" + actualTypeName + "." + inv.property,
                        expected = $"Value in range [{(inv.hasMinValue ? inv.minValue.ToString() : "-inf")}, {(inv.hasMaxValue ? inv.maxValue.ToString() : "+inf")}]",
                        observed = val.ToString(),
                        suggestion = "Adjust property value inside valid bounds"
                    });
                }
            }
        }

        private static void ScanSceneObjects(Scene scene, List<MagicArchiveContractEntry> globalEntries, Dictionary<string, Type> resolvedTypes, MagicArchiveReport report)
        {
            foreach (var root in scene.GetRootGameObjects())
            {
                CheckMissingScripts(root, scene.path, report);
                foreach (var entry in globalEntries)
                {
                    if (!string.IsNullOrEmpty(entry.scene) && !string.Equals(entry.scene, scene.path, StringComparison.Ordinal))
                    {
                        continue;
                    }
                    if (!resolvedTypes.TryGetValue(entry.id ?? entry.component, out var expectedType)) continue;
                    var matches = FindAssignableComponents(root, expectedType);
                    foreach (var comp in matches)
                    {
                        InspectComponentInvariants(comp, entry, scene.path, report);
                    }
                }
            }
        }

        private static void ScanLoadedScenesReadOnly(List<MagicArchiveContractEntry> globalEntries, Dictionary<string, Type> resolvedTypes, MagicArchiveReport report)
        {
            for (var i = 0; i < SceneManager.sceneCount; i++)
            {
                var scene = SceneManager.GetSceneAt(i);
                if (!scene.isLoaded) continue;
                if (!string.IsNullOrEmpty(scene.path) && !report.coverage.openScenesExamined.Contains(scene.path))
                {
                    report.coverage.openScenesExamined.Add(scene.path);
                }
                ScanSceneObjects(scene, globalEntries, resolvedTypes, report);
            }
            if (EditorSceneManager.GetActiveScene().isDirty)
            {
                report.limitations.Add("Active scene has unsaved changes; inspection performed read-only without saving.");
            }
        }

        private static void ScanClosedScenesReadOnly(List<MagicArchiveContractEntry> globalEntries, Dictionary<string, Type> resolvedTypes, MagicArchiveReport report)
        {
            var sceneGuids = AssetDatabase.FindAssets("t:Scene", new[] { "Assets" });
            foreach (var sGuid in sceneGuids)
            {
                var sPath = AssetDatabase.GUIDToAssetPath(sGuid);
                if (report.coverage.openScenesExamined.Contains(sPath)) continue;
                var opened = EditorSceneManager.OpenScene(sPath, OpenSceneMode.Additive);
                try
                {
                    if (!report.coverage.closedScenesExamined.Contains(sPath))
                    {
                        report.coverage.closedScenesExamined.Add(sPath);
                    }
                    ScanSceneObjects(opened, globalEntries, resolvedTypes, report);
                }
                finally
                {
                    EditorSceneManager.CloseScene(opened, true);
                }
            }
        }
    }
}
