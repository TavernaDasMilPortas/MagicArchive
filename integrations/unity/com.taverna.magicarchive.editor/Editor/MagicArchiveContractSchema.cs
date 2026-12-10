using System;
using System.Collections.Generic;

namespace MagicArchive.Editor
{
    [Serializable]
    public class MagicArchiveContractFile
    {
        public int schemaVersion = 2;
        public int version = 1;
        public List<MagicArchiveContractEntry> contracts = new List<MagicArchiveContractEntry>();
        public List<MagicArchiveLegacyRule> rules = new List<MagicArchiveLegacyRule>();
    }

    [Serializable]
    public class MagicArchiveLegacyRule
    {
        public string id;
        public string type;
        public string property;
        public string reason;
        public string kind;
        public string bindingMode;
        public string assetPath;
        public string guid;
        public string scene;
        public string severity = "error";
        public int minLength = 1;
        public bool allowNullElements = false;
        public string whenProperty;
        public string whenEquals;
        public List<string> allowedValues = new List<string>();
    }

    [Serializable]
    public class MagicArchivePropertyInvariant
    {
        public string kind = "required_reference";
        public string property;
        public string bindingMode = "inspector_required";
        public int minLength = 1;
        public bool allowNullElements = false;
        public double minValue;
        public bool hasMinValue = false;
        public double maxValue;
        public bool hasMaxValue = false;
        public List<string> allowedValues = new List<string>();
        public string whenProperty;
        public string whenEquals;
        public string reason;
    }

    [Serializable]
    public class MagicArchiveContractEntry
    {
        public string id;
        public string guid;
        public string assetPath;
        public string scene;
        public string component;
        public string severity = "error";
        public List<string> requiredProperties = new List<string>();
        public List<string> optionalProperties = new List<string>();
        public List<string> runtimeProperties = new List<string>();
        public List<MagicArchivePropertyInvariant> invariants = new List<MagicArchivePropertyInvariant>();
    }

    [Serializable]
    public class MagicArchiveCoverage
    {
        public List<string> examinedAssets = new List<string>();
        public List<string> examinedPrefabs = new List<string>();
        public List<string> openScenesExamined = new List<string>();
        public List<string> closedScenesExamined = new List<string>();
        public List<string> evaluatedComponents = new List<string>();
        public List<string> evaluatedProperties = new List<string>();
        public List<string> appliedContracts = new List<string>();
        public List<string> ignoredFiles = new List<string>();
        public List<string> unexecutedChecks = new List<string>();
        public bool isCompleteProjectValidation = false;
    }

    [Serializable]
    public class MagicArchiveFinding
    {
        public string code;
        public string severity;
        public string path;
        public string location;
        public string expected;
        public string observed;
        public string suggestion;
    }

    [Serializable]
    public class MagicArchiveReport
    {
        public int schemaVersion = 2;
        public string checkerId;
        public string nonce;
        public string revision;
        public string fingerprint;
        public string status;
        public int exitCode;
        public string unityVersion;
        public bool compileStateObserved;
        public bool editorIdle;
        public string testFilter;
        public string testResultsXmlPath;
        public int totalFindings;
        public MagicArchiveCoverage coverage = new MagicArchiveCoverage();
        public List<MagicArchiveFinding> findings = new List<MagicArchiveFinding>();
        public List<string> limitations = new List<string>();
    }
}
