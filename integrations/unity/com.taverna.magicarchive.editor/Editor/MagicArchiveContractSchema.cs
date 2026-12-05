using System;
using System.Collections.Generic;

namespace MagicArchive.Editor
{
    [Serializable]
    public class MagicArchiveContractFile
    {
        public int version = 1;
        public List<MagicArchiveContractEntry> contracts = new List<MagicArchiveContractEntry>();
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
        public int schemaVersion = 1;
        public string checkerId;
        public string nonce;
        public string revision;
        public string fingerprint;
        public string status;
        public int exitCode;
        public string unityVersion;
        public string testFilter;
        public string testResultsXmlPath;
        public int totalFindings;
        public List<MagicArchiveFinding> findings = new List<MagicArchiveFinding>();
        public List<string> limitations = new List<string>();
    }
}
