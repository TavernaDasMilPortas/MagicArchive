using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

[assembly: AssemblyTitle("MagicArchive Setup")]
[assembly: AssemblyProduct("MagicArchive")]
[assembly: AssemblyVersion("0.9.1.0")]
[assembly: AssemblyFileVersion("0.9.1.0")]

namespace MagicArchive.Setup
{
    public sealed class ProcessResult
    {
        public int ExitCode;
        public string Stdout;
        public string Stderr;
    }

    public static class Program
    {
        private const string EmbeddedZipName = "MagicArchive.Payload.zip";
        private const string EmbeddedShaName = "MagicArchive.Payload.sha256";

        [STAThread]
        public static int Main(string[] args)
        {
            var opts = ParseArgs(args);
            if (opts.ContainsKey("human-intent")) return RunHumanIntent(opts);
            if (opts.ContainsKey("headless-test"))
            {
                bool hasEmb = HasEmbeddedPayload();
                Console.WriteLine("{\"ok\":true,\"peArch\":\"x64\",\"guiCapable\":true,\"embeddedPayload\":" + (hasEmb ? "true" : "false") + ",\"modes\":[\"install\",\"update\",\"repair\",\"uninstall\",\"consent\",\"theme\",\"recover-companion\",\"verify-manifest\",\"verify-embedded\",\"maintenance-center\",\"library-transfer\",\"advanced-workbench\",\"human-intent\"]}");
                return 0;
            }
            if (opts.ContainsKey("verify-embedded"))
            {
                return VerifyEmbeddedPayloadCommand();
            }
            if (opts.ContainsKey("verify-manifest"))
            {
                string dir = !string.IsNullOrEmpty(opts["verify-manifest"])
                    ? opts["verify-manifest"]
                    : AppDomain.CurrentDomain.BaseDirectory;
                return VerifyManifest(dir);
            }
            if (opts.ContainsKey("install"))
            {
                var r = RunInstallOrUpdate(opts);
                if (!string.IsNullOrEmpty(r.Stdout)) Console.WriteLine(r.Stdout.TrimEnd());
                if (!string.IsNullOrEmpty(r.Stderr)) Console.Error.WriteLine(r.Stderr.TrimEnd());
                return r.ExitCode;
            }
            if (opts.ContainsKey("repair"))
            {
                var r = RunRepair(opts);
                if (!string.IsNullOrEmpty(r.Stdout)) Console.WriteLine(r.Stdout.TrimEnd());
                if (!string.IsNullOrEmpty(r.Stderr)) Console.Error.WriteLine(r.Stderr.TrimEnd());
                return r.ExitCode;
            }
            if (opts.ContainsKey("uninstall"))
            {
                var r = RunUninstall(opts);
                if (!string.IsNullOrEmpty(r.Stdout)) Console.WriteLine(r.Stdout.TrimEnd());
                if (!string.IsNullOrEmpty(r.Stderr)) Console.Error.WriteLine(r.Stderr.TrimEnd());
                return r.ExitCode;
            }
            if (opts.ContainsKey("consent"))
            {
                return RunConsent(opts);
            }
            if (opts.ContainsKey("theme"))
            {
                var r = RunThemeToggle(opts);
                if (!string.IsNullOrEmpty(r.Stdout)) Console.WriteLine(r.Stdout.TrimEnd());
                if (!string.IsNullOrEmpty(r.Stderr)) Console.Error.WriteLine(r.Stderr.TrimEnd());
                return r.ExitCode;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (opts.ContainsKey("advanced-workbench")) Application.Run(new AdvancedLocalForm(opts));
            else if (opts.ContainsKey("library-transfer")){
                using(var transfer=new LibraryTransferForm(opts)){
                    if(transfer.ShowDialog()==DialogResult.OK&&transfer.ImportedPath!=null){
                        opts.Remove("library-transfer");
                        opts["data"]=transfer.ImportedPath;
                        Application.Run(new SetupMainForm(opts));
                    }
                }
            }
            else Application.Run(new SetupMainForm(opts));
            return 0;
        }

        private static Dictionary<string, string> ParseArgs(string[] args)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (!a.StartsWith("--")) continue;
                string key = a.Substring(2);
                string val = "";
                if (i + 1 < args.Length && !args[i + 1].StartsWith("--"))
                {
                    val = args[i + 1];
                    i++;
                }
                dict[key] = val;
            }
            return dict;
        }

        public static bool HasEmbeddedPayload()
        {
            var asm = Assembly.GetExecutingAssembly();
            return asm.GetManifestResourceInfo(EmbeddedZipName) != null &&
                   asm.GetManifestResourceInfo(EmbeddedShaName) != null;
        }

        public static int VerifyEmbeddedPayloadCommand()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                if (!HasEmbeddedPayload())
                {
                    Console.Error.WriteLine("{\"ok\":false,\"error\":\"NO_EMBEDDED_PAYLOAD\"}");
                    return 2;
                }
                string expectedSha;
                using (var s = asm.GetManifestResourceStream(EmbeddedShaName))
                using (var sr = new StreamReader(s, Encoding.UTF8))
                {
                    expectedSha = sr.ReadToEnd().Trim().ToLowerInvariant();
                }
                string actualSha;
                long bytes;
                using (var s = asm.GetManifestResourceStream(EmbeddedZipName))
                using (var sha = SHA256.Create())
                {
                    bytes = s.Length;
                    actualSha = BytesToHex(sha.ComputeHash(s));
                }
                if (actualSha != expectedSha)
                {
                    Console.Error.WriteLine("{\"ok\":false,\"error\":\"EMBEDDED_PAYLOAD_CHECKSUM_MISMATCH\"}");
                    return 4;
                }
                Console.WriteLine("{\"ok\":true,\"embeddedPayload\":true,\"sha256\":\"" + actualSha + "\",\"bytes\":" + bytes + "}");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("{\"ok\":false,\"error\":\"" + EscapeJson(ex.Message) + "\"}");
                return 1;
            }
        }

        private static string ExtractEmbeddedPayloadToTemp()
        {
            var asm = Assembly.GetExecutingAssembly();
            if (!HasEmbeddedPayload())
                throw new InvalidOperationException("No embedded payload present in executable and no --source directory provided.");

            string expectedSha;
            using (var s = asm.GetManifestResourceStream(EmbeddedShaName))
            using (var sr = new StreamReader(s, Encoding.UTF8))
            {
                expectedSha = sr.ReadToEnd().Trim().ToLowerInvariant();
            }

            string extractDir = Path.Combine(Path.GetTempPath(), "ma-payload-" + DateTime.UtcNow.Ticks);
            Directory.CreateDirectory(extractDir);
            string tempZip = Path.Combine(extractDir, "_payload.zip");
            try
            {
                using (var s = asm.GetManifestResourceStream(EmbeddedZipName))
                using (var fs = File.Create(tempZip))
                {
                    s.CopyTo(fs);
                }
                string actualSha = Sha256Hex(tempZip);
                if (actualSha != expectedSha)
                    throw new InvalidDataException("Embedded payload SHA-256 verification failed.");

                string fullBase = Path.GetFullPath(extractDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                using (var archive = ZipFile.OpenRead(tempZip))
                {
                    foreach (var entry in archive.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                        if (Path.IsPathRooted(rel) || rel.Contains(".."))
                            throw new InvalidDataException("Unsafe path inside embedded archive: " + entry.FullName);
                        string dest = Path.GetFullPath(Path.Combine(extractDir, rel));
                        if (!dest.StartsWith(fullBase, StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException("Zip entry escapes target dir: " + entry.FullName);
                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        entry.ExtractToFile(dest, true);
                    }
                }
                File.Delete(tempZip);
                return extractDir;
            }
            catch
            {
                try { if (Directory.Exists(extractDir)) Directory.Delete(extractDir, true); } catch { }
                throw;
            }
        }

        public static int VerifyManifest(string dir)
        {
            string err;
            int code = VerifyManifestDetailed(dir, out err);
            if (code == 0)
            {
                Console.WriteLine("{\"ok\":true,\"verified\":\"" + EscapeJson(Path.GetFullPath(dir)) + "\"}");
            }
            else
            {
                Console.Error.WriteLine(err);
            }
            return code;
        }

        public static int VerifyManifestDetailed(string dir, out string err)
        {
            err = null;
            try
            {
                string full = Path.GetFullPath(dir);
                string pkg = Path.Combine(full, "package.json");
                string sums = Path.Combine(full, "SHA256SUMS.txt");
                if (!File.Exists(pkg))
                {
                    err = "Missing package.json in " + full;
                    return 2;
                }
                if (File.Exists(sums))
                {
                    foreach (string line in File.ReadAllLines(sums))
                    {
                        if (string.IsNullOrWhiteSpace(line)) continue;
                        int idx = line.IndexOf("  ", StringComparison.Ordinal);
                        if (idx != 64)
                        {
                            err = "Invalid SHA256SUMS entry format";
                            return 3;
                        }
                        string expected = line.Substring(0, 64).Trim().ToLowerInvariant();
                        string rel = line.Substring(66).Trim().Replace('/', Path.DirectorySeparatorChar);
                        if (Path.IsPathRooted(rel) || rel.Contains(".."))
                        {
                            err = "Unsafe traversal or rooted path in SHA256SUMS: " + rel;
                            return 3;
                        }
                        string fullBase = full.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        string target = Path.GetFullPath(Path.Combine(full, rel));
                        if (!target.StartsWith(fullBase, StringComparison.OrdinalIgnoreCase))
                        {
                            err = "Path escapes manifest directory: " + rel;
                            return 3;
                        }
                        if (!File.Exists(target))
                        {
                            err = "Missing file from SHA256SUMS: " + rel;
                            return 3;
                        }
                        string actual = Sha256Hex(target);
                        if (actual != expected)
                        {
                            err = "Checksum mismatch: " + rel;
                            return 4;
                        }
                    }
                }
                return 0;
            }
            catch (Exception ex)
            {
                err = ex.Message;
                return 1;
            }
        }

        public static string DefaultRuntimeDir()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "runtime");
        }

        public static string DefaultDataDir()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "data");
        }

        public static ProcessResult RunInstallOrUpdate(Dictionary<string, string> opts)
        {
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : DefaultRuntimeDir();
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : DefaultDataDir();
            string homeDir = opts.ContainsKey("home") && !string.IsNullOrEmpty(opts["home"])
                ? Path.GetFullPath(opts["home"])
                : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string port = opts.ContainsKey("port") && !string.IsNullOrEmpty(opts["port"]) ? opts["port"] : "47831";
            string shortcutsDir = opts.ContainsKey("shortcuts-dir") && !string.IsNullOrEmpty(opts["shortcuts-dir"])
                ? Path.GetFullPath(opts["shortcuts-dir"])
                : "";
            string agyPath = opts.ContainsKey("agy-path") ? opts["agy-path"] : "";

            string nodeCheckErr;
            if (!CheckNodeMinVersion(out nodeCheckErr))
            {
                return new ProcessResult { ExitCode = 2, Stdout = "", Stderr = "{\"ok\":false,\"error\":\"" + EscapeJson(nodeCheckErr) + "\"}" };
            }

            string tempExtracted = null;
            string source = null;
            string backupDir = null;
            bool preserveRecovery = false;
            FileStream maintenanceGuard = null;
            bool targetExistedBefore = Directory.Exists(target);
            string journalPath = Path.Combine(dataDir, "setup-journal.json");

            try
            {
                if (opts.ContainsKey("source") && !string.IsNullOrEmpty(opts["source"]))
                {
                    source = Path.GetFullPath(opts["source"]);
                }
                else if (HasEmbeddedPayload())
                {
                    tempExtracted = ExtractEmbeddedPayloadToTemp();
                    source = tempExtracted;
                }
                else if (File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "package.json")))
                {
                    source = AppDomain.CurrentDomain.BaseDirectory;
                }
                else
                {
                    return new ProcessResult
                    {
                        ExitCode = 2,
                        Stdout = "",
                        Stderr = "{\"ok\":false,\"error\":\"SOURCE_UNAVAILABLE: Executable has no embedded payload and --source was not provided.\"}"
                    };
                }

                string manifestErr;
                int verifyCode = VerifyManifestDetailed(source, out manifestErr);
                if (verifyCode != 0)
                {
                    return new ProcessResult
                    {
                        ExitCode = verifyCode,
                        Stdout = "",
                        Stderr = "{\"ok\":false,\"error\":\"SOURCE_MANIFEST_INVALID\",\"detail\":\"" + EscapeJson(manifestErr) + "\"}"
                    };
                }

                Directory.CreateDirectory(dataDir);
                maintenanceGuard = new FileStream(Path.Combine(dataDir,"setup-maintenance.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
                if (File.Exists(journalPath))
                {
                    var prior = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(journalPath));
                    object state;
                    if (!prior.TryGetValue("state", out state) || !new List<string>{"completed","partial","rolled_back"}.Contains(Convert.ToString(state)))
                        return new ProcessResult { ExitCode = 2, Stdout = "", Stderr = "SETUP_RECOVERY_REQUIRED: preserve o journal e o backup antes de repetir." };
                }
                var stopped = RunMaintenance(opts, "stop", scriptRoot: source);
                if (stopped.ExitCode != 0) return stopped;
                Directory.CreateDirectory(dataDir);
                WriteSetupJournal(journalPath, "staging", source, target);
                var offline = RunMaintenance(opts,"assert-stopped",scriptRoot:source);
                if(offline.ExitCode!=0){WriteSetupJournal(journalPath,"rolled_back",source,target);return offline;}

                // Backup previous runtime only when mutations will occur (keeps pure-unchanged rollback fast)
                if (targetExistedBefore)
                {
                    backupDir = target.TrimEnd(Path.DirectorySeparatorChar) + ".backup-" + DateTime.UtcNow.Ticks;
                    WriteSetupJournal(journalPath,"staging",source,target,backupDir);
                }

                int copied = 0;
                int skippedUnchanged = 0;

                // Determine if target differs before taking filesystem backup; stage entire verified payload tree
                Directory.CreateDirectory(target);
                var pendingOps = new List<KeyValuePair<string, string>>();
                CollectCopyOps(source, target, pendingOps, ref skippedUnchanged);

                string selfExe = Assembly.GetExecutingAssembly().Location;
                string targetExe = Path.Combine(target, "MagicArchive-Setup.exe");
                if (File.Exists(selfExe) && (!File.Exists(targetExe) || Sha256Hex(selfExe) != Sha256Hex(targetExe)))
                {
                    pendingOps.Add(new KeyValuePair<string, string>(selfExe, targetExe));
                }

                if (pendingOps.Count > 0 && targetExistedBefore && backupDir != null)
                {
                    CopyTreeRaw(target, backupDir);
                }

                try
                {
                    foreach (var op in pendingOps)
                    {
                        CopySingleWithRetry(op.Key, op.Value);
                        copied++;
                    }

                    string targetManifestErr;
                    int targetVerify = VerifyManifestDetailed(target, out targetManifestErr);
                    if (targetVerify != 0)
                    {
                        throw new InvalidDataException("Staged target manifest check failed: " + targetManifestErr);
                    }

                    // Run real runtime setup & verification (runtime integrity, agy plugin install, global MCP, Core start, shortcuts)
                    string runtimeScript = Path.Combine(target, "scripts", "setup-runtime.mjs");
                    if (!File.Exists(runtimeScript))
                        throw new FileNotFoundException("Missing runtime configurator scripts/setup-runtime.mjs in " + target);

                    var cli = new List<string>
                    {
                        QuoteWin32Arg(runtimeScript),
                        "post-install",
                        "--target", QuoteWin32Arg(target),
                        "--data", QuoteWin32Arg(dataDir),
                        "--home", QuoteWin32Arg(homeDir),
                        "--port", QuoteWin32Arg(port),
                        "--setup-exe", QuoteWin32Arg(File.Exists(targetExe) ? targetExe : selfExe)
                    };
                    if (!string.IsNullOrEmpty(shortcutsDir))
                    {
                        cli.Add("--shortcuts-dir");
                        cli.Add(QuoteWin32Arg(shortcutsDir));
                    }
                    if (!string.IsNullOrEmpty(agyPath))
                    {
                        cli.Add("--agy-path");
                        cli.Add(QuoteWin32Arg(agyPath));
                    }
                    if (opts.ContainsKey("skip-host")) cli.Add("--skip-host");
                    if (opts.ContainsKey("no-plugin")) cli.Add("--no-plugin");
                    if (opts.ContainsKey("no-start-core")) cli.Add("--no-start-core");
                    if (opts.ContainsKey("no-shortcuts")) cli.Add("--no-shortcuts");
                    if (opts.ContainsKey("recover-companion")) cli.Add("--recover-companion");
                    if (opts.ContainsKey("install-agy-cli")) cli.Add("--install-agy-cli");
                    if (opts.ContainsKey("confirm-consent")) cli.Add("--confirm-consent");

                    WriteSetupJournal(journalPath,"runtime_ready",source,target,backupDir);
                    var post = RunNodeCommand(cli);
                    if (post.ExitCode != 0 && post.ExitCode != 10)
                    {
                        throw new InvalidOperationException("post-install verification failed: " + (string.IsNullOrEmpty(post.Stderr) ? post.Stdout : post.Stderr));
                    }

                    bool isPartial = post.ExitCode == 10;
                    WriteSetupJournal(journalPath, isPartial ? "partial" : "completed", source, target);
                    string summaryJson = "{\"ok\":" + (isPartial ? "false" : "true") +
                        ",\"installStatus\":\"" + (isPartial ? "partial" : "complete") + "\"" +
                        ",\"action\":\"install\",\"copied\":" + copied +
                        ",\"skippedUnchanged\":" + skippedUnchanged +
                        ",\"target\":\"" + EscapeJson(target) + "\"" +
                        ",\"dataDir\":\"" + EscapeJson(dataDir) + "\"" +
                        ",\"postInstall\":" + (string.IsNullOrWhiteSpace(post.Stdout) ? "null" : post.Stdout.Trim()) + "}";
                    return new ProcessResult { ExitCode = isPartial ? 10 : 0, Stdout = summaryJson, Stderr = "" };
                }
                catch (Exception ex)
                {
                    bool restored = false;
                    try
                    {
                        WriteSetupJournal(journalPath,"staging",source,target,backupDir);
                        var safe = RunMaintenance(opts, "assert-stopped", scriptRoot: source);
                        if (safe.ExitCode != 0) throw new InvalidOperationException("Core não comprovadamente parado; preservar backup.");
                        if (backupDir != null && Directory.Exists(backupDir))
                        {
                            if (Directory.Exists(target)) Directory.Delete(target, true);
                            CopyTreeRaw(backupDir, target);
                            string restoredManifestError;
                            restored = VerifyManifestDetailed(target, out restoredManifestError) == 0;
                        }
                        else if (!targetExistedBefore)
                        {
                            if (Directory.Exists(target)) Directory.Delete(target, true);
                            restored = !Directory.Exists(target);
                        }
                        else if (pendingOps.Count == 0) restored = true;
                    }
                    catch { restored = false; }
                    preserveRecovery = !restored;
                    WriteSetupJournal(journalPath, restored ? "rolled_back" : "recovery_required", source, target, restored?null:backupDir);
                    return new ProcessResult
                    {
                        ExitCode = 1,
                        Stdout = "",
                        Stderr = "{\"ok\":false,\"action\":\"install\",\"rolledBack\":" + (restored ? "true" : "false") + ",\"recoveryRequired\":" + (restored ? "false" : "true") + ",\"backup\":\"" + EscapeJson(backupDir ?? "") + "\",\"error\":\"" + EscapeJson(ex.Message) + "\"}"
                    };
                }
            }
            finally
            {
                if (!preserveRecovery && backupDir != null && Directory.Exists(backupDir))
                {
                    try { Directory.Delete(backupDir, true); } catch { }
                }
                if(maintenanceGuard!=null)maintenanceGuard.Dispose();
                if (tempExtracted != null && Directory.Exists(tempExtracted))
                {
                    try { Directory.Delete(tempExtracted, true); } catch { }
                }
            }
        }

        internal static ProcessResult RunAdvancedLocal(Dictionary<string,string> opts, Dictionary<string,object> request)
        {
            string target=opts.ContainsKey("target")?Path.GetFullPath(opts["target"]):DefaultRuntimeDir();
            string data=opts.ContainsKey("data")?Path.GetFullPath(opts["data"]):DefaultDataDir();
            string script=LocateRuntimeScript("advanced-local.mjs",target);
            if(script==null)return new ProcessResult{ExitCode=2,Stdout="",Stderr="Runtime de operações avançadas indisponível."};
            var serializer=new JavaScriptSerializer{MaxJsonLength=32*1024*1024};
            request["dataDir"]=data;
            string uri=serializer.Serialize(new Uri(Path.GetFullPath(script)).AbsoluteUri);
            // Fixed import, not caller-provided code. Local-only input is serialized on stdin.
            string js="import {advancedCatalog,prepareAdvanced,runAdvanced} from "+uri+"; const chunks=[];let n=0;for await(const b of process.stdin){n+=b.length;if(n>1048576)throw Error('Request too large');chunks.push(b);}const q=JSON.parse(Buffer.concat(chunks).toString('utf8'));try{let out;if(q.mode==='catalog')out={actions:advancedCatalog()};else if(q.mode==='preview')out=prepareAdvanced(q);else if(q.mode==='execute')out=await runAdvanced(q);else throw Error('Unknown local mode');console.log(JSON.stringify(out));}catch(e){console.error(JSON.stringify({error:e.code??'ADVANCED_REJECTED',message:e.message}));process.exitCode=1;}";
            return RunNodeCommand(new List<string>{"--input-type=module","-e",QuoteWin32Arg(js)},serializer.Serialize(request),Timeout.Infinite);
        }

        internal static ProcessResult RunNativeTransfer(Dictionary<string,string> opts, Dictionary<string,object> request)
        {
            string target=opts.ContainsKey("target")?Path.GetFullPath(opts["target"]):DefaultRuntimeDir();
            string script=LocateRuntimeScript("library-transfer-native.mjs",target);
            if(script==null)return new ProcessResult{ExitCode=2,Stdout="",Stderr="Broker de transferência indisponível; instale o runtime V6."};
            return RunNodeCommand(new List<string>{QuoteWin32Arg(script)},new JavaScriptSerializer().Serialize(request),Timeout.Infinite);
        }

        public static ProcessResult RunMaintenance(Dictionary<string, string> opts, string action, string channel = "stable", string tag = null, string scriptRoot = null)
        {
            string target = opts.ContainsKey("target") ? Path.GetFullPath(opts["target"]) : DefaultRuntimeDir();
            string data = opts.ContainsKey("data") ? Path.GetFullPath(opts["data"]) : DefaultDataDir();
            string script = scriptRoot == null ? LocateRuntimeScript("setup-runtime.mjs", target) : Path.Combine(scriptRoot, "scripts", "setup-runtime.mjs");
            if (script == null || !File.Exists(script)) return new ProcessResult { ExitCode = 2, Stdout = "", Stderr = "Runtime de manutenção indisponível." };
            var args = new List<string> { QuoteWin32Arg(script), "maintenance", "--action", QuoteWin32Arg(action), "--target", QuoteWin32Arg(target), "--data", QuoteWin32Arg(data), "--channel", QuoteWin32Arg(channel) };
            if (tag != null) { args.Add("--tag"); args.Add(QuoteWin32Arg(tag)); }
            return RunNodeCommand(args);
        }

        public static ProcessResult RunRepair(Dictionary<string, string> opts)
        {
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : DefaultRuntimeDir();
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : DefaultDataDir();
            string runtimeScript = LocateRuntimeScript("setup-runtime.mjs", target);
            if (runtimeScript == null)
            {
                return new ProcessResult
                {
                    ExitCode = 2,
                    Stdout = "",
                    Stderr = "{\"ok\":false,\"error\":\"REPAIR_SCRIPT_NOT_FOUND: install runtime first or pass --target.\"}"
                };
            }
            return RunNodeCommand(new List<string>
            {
                QuoteWin32Arg(runtimeScript),
                "repair",
                "--data", QuoteWin32Arg(dataDir)
            });
        }

        public static ProcessResult RunUninstall(Dictionary<string, string> opts)
        {
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : DefaultRuntimeDir();
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : DefaultDataDir();
            var stopped = RunMaintenance(opts, "stop");
            if (stopped.ExitCode != 0) return stopped;
            bool purged = false;
            if (Directory.Exists(target))
            {
                Directory.Delete(target, true);
                purged = true;
            }
            return new ProcessResult
            {
                ExitCode = 0,
                Stdout = "{\"ok\":true,\"action\":\"uninstall\",\"runtimeRemoved\":" + (purged ? "true" : "false") + ",\"knowledgePreserved\":true,\"dataDir\":\"" + EscapeJson(dataDir) + "\"}",
                Stderr = ""
            };
        }

        public static int RunHumanIntent(Dictionary<string, string> opts)
        {
            var allowed = new HashSet<string>(new string[] { "human-intent", "project-id", "intent-id", "data", "target" }, StringComparer.OrdinalIgnoreCase);
            foreach (string key in opts.Keys) if (!allowed.Contains(key)) return 4;
            if (!Environment.UserInteractive || !opts.ContainsKey("project-id") || !opts.ContainsKey("intent-id")) return 4;
            string pid = opts["project-id"], intent = opts["intent-id"];
            if (!System.Text.RegularExpressions.Regex.IsMatch(pid, "^project-[a-f0-9]{16}$") ||
                !System.Text.RegularExpressions.Regex.IsMatch(intent, "^intent-[a-f0-9-]{36}$")) return 2;
            string data = opts.ContainsKey("data") ? Path.GetFullPath(opts["data"]) : DefaultDataDir();
            string runtime = opts.ContainsKey("target") ? Path.GetFullPath(opts["target"]) : DefaultRuntimeDir();
            if (!File.Exists(Path.Combine(runtime,"scripts","human-intent-local.mjs"))) return 2;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var dlg = new HumanIntentDialog(pid,intent,data,runtime))
                return dlg.ShowDialog() == DialogResult.OK ? 0 : 1;
        }

        public static int RunConsent(Dictionary<string, string> opts)
        {
            // Never allow declarative headless bypass flags to substitute human interactive confirmation.
            if (opts.ContainsKey("confirm") || opts.ContainsKey("yes") || opts.ContainsKey("auto-confirm") || opts.ContainsKey("actor") || opts.ContainsKey("non-interactive-test"))
            {
                Console.Error.WriteLine("CONSENT_HEADLESS_FORBIDDEN: interactive human GUI confirmation is mandatory; declarative flags are rejected.");
                return 4;
            }
            if (!Environment.UserInteractive)
            {
                Console.Error.WriteLine("CONSENT_INTERACTIVE_REQUIRED: desktop interactive session required for project authorization.");
                return 4;
            }

            string project = opts.ContainsKey("project") ? opts["project"] : "";
            string projectId = opts.ContainsKey("project-id") ? opts["project-id"] : "";
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"]) ? opts["data"] : DefaultDataDir();
            string action = opts.ContainsKey("action") && !string.IsNullOrEmpty(opts["action"]) ? opts["action"] : "activate_project";
            string proposalHash = opts.ContainsKey("proposal-hash") ? opts["proposal-hash"] : "";
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"]) ? opts["target"] : DefaultRuntimeDir();

            if (string.IsNullOrEmpty(project) || string.IsNullOrEmpty(projectId))
            {
                Console.Error.WriteLine("--project and --project-id are required for --consent");
                return 2;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var dlg = new ConsentConfirmDialog(projectId, project, dataDir, target, action, proposalHash))
            {
                var dr = dlg.ShowDialog();
                return dr == DialogResult.OK ? 0 : 1;
            }
        }

        public static ProcessResult RunThemeToggle(Dictionary<string, string> opts)
        {
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : DefaultRuntimeDir();
            string settingsPath = opts.ContainsKey("settings") && !string.IsNullOrEmpty(opts["settings"])
                ? Path.GetFullPath(opts["settings"])
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Antigravity", "User", "settings.json");

            string themeScript = LocateRuntimeScript("arcane-theme.mjs", target);
            if (themeScript == null)
            {
                return new ProcessResult
                {
                    ExitCode = 2,
                    Stdout = "",
                    Stderr = "{\"ok\":false,\"error\":\"THEME_SCRIPT_NOT_FOUND\"}"
                };
            }

            var args = new List<string>
            {
                QuoteWin32Arg(themeScript),
                opts.ContainsKey("disable") ? "--disable" : "--enable",
                "--settings", QuoteWin32Arg(settingsPath)
            };
            if (opts.ContainsKey("no-font")) args.Add("--no-font");
            return RunNodeCommand(args);
        }

        private static string LocateRuntimeScript(string fileName, string preferredRuntime)
        {
            var candidates = new[]
            {
                Path.Combine(preferredRuntime ?? "", "scripts", fileName),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "scripts", fileName),
                Path.Combine(Directory.GetCurrentDirectory(), "scripts", fileName)
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            return null;
        }

        private static bool CheckNodeMinVersion(out string error)
        {
            error = null;
            try
            {
                var r = RunNodeCommand(new List<string> { "-p", "process.versions.node" });
                if (r.ExitCode != 0)
                {
                    error = "Node.js >= 22.13.0 not found or failed to start.";
                    return false;
                }
                string[] parts = r.Stdout.Trim().Split('.');
                int maj = int.Parse(parts[0]);
                int min = int.Parse(parts[1]);
                if (maj < 22 || (maj == 22 && min < 13))
                {
                    error = "Node.js >= 22.13.0 required, found " + r.Stdout.Trim();
                    return false;
                }
                return true;
            }
            catch (Exception ex)
            {
                error = "Node.js runtime check failed: " + ex.Message;
                return false;
            }
        }

        internal static ProcessResult RunNodeCommand(List<string> rawArgs, string stdin = null, int timeoutMs = 120000)
        {
            var psi = new ProcessStartInfo("node", string.Join(" ", rawArgs.ToArray()))
            {
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                RedirectStandardInput = stdin != null,
                CreateNoWindow = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            var stdoutSb = new StringBuilder();
            var stderrSb = new StringBuilder();
            var outLock = new object();
            var errLock = new object();
            using (var outDone = new ManualResetEventSlim(false))
            using (var errDone = new ManualResetEventSlim(false))
            using (var proc = new Process { StartInfo = psi })
            {
                proc.OutputDataReceived += (_, e) =>
                {
                    if (e.Data == null)
                    {
                        outDone.Set();
                    }
                    else
                    {
                        lock (outLock) { stdoutSb.AppendLine(e.Data); }
                    }
                };
                proc.ErrorDataReceived += (_, e) =>
                {
                    if (e.Data == null)
                    {
                        errDone.Set();
                    }
                    else
                    {
                        lock (errLock) { stderrSb.AppendLine(e.Data); }
                    }
                };
                proc.Start();
                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();
                if (stdin != null) {
                    // JSON protocols use ASCII escapes to avoid Windows code-page conversion.
                    var ascii = new StringBuilder(stdin.Length);
                    foreach(char ch in stdin) { if(ch>127)ascii.Append("\\u").Append(((int)ch).ToString("x4"));else ascii.Append(ch); }
                    proc.StandardInput.Write(ascii.ToString()); proc.StandardInput.Close();
                }

                if (!proc.WaitForExit(timeoutMs))
                {
                    try { proc.Kill(); } catch { }
                    try { proc.CancelOutputRead(); } catch { }
                    try { proc.CancelErrorRead(); } catch { }
                    string errSnapshot;
                    string outSnapshot;
                    lock (outLock) { outSnapshot = stdoutSb.ToString(); }
                    lock (errLock) { errSnapshot = stderrSb.ToString(); }
                    return new ProcessResult
                    {
                        ExitCode = 124,
                        Stdout = outSnapshot,
                        Stderr = string.IsNullOrEmpty(errSnapshot) ? "Process timed out after 120s" : errSnapshot
                    };
                }

                // Wait briefly for buffered stdout/stderr lines without hanging if a detached child inherited pipe handles.
                outDone.Wait(400);
                errDone.Wait(400);
                try { proc.CancelOutputRead(); } catch { }
                try { proc.CancelErrorRead(); } catch { }
                lock (outLock)
                lock (errLock)
                {
                    return new ProcessResult
                    {
                        ExitCode = proc.ExitCode,
                        Stdout = stdoutSb.ToString(),
                        Stderr = stderrSb.ToString()
                    };
                }
            }
        }

        private static void CollectCopyOps(string srcDir, string dstDir, List<KeyValuePair<string, string>> ops, ref int skipped)
        {
            Directory.CreateDirectory(dstDir);
            foreach (string file in Directory.GetFiles(srcDir))
            {
                string name = Path.GetFileName(file);
                if (name.Equals("_payload.zip", StringComparison.OrdinalIgnoreCase) ||
                    name.Equals("MagicArchive-Setup.exe", StringComparison.OrdinalIgnoreCase) ||
                    name.EndsWith(".sqlite", StringComparison.OrdinalIgnoreCase) ||
                    name.EndsWith(".sqlite-wal", StringComparison.OrdinalIgnoreCase) ||
                    name.EndsWith(".sqlite-shm", StringComparison.OrdinalIgnoreCase)) continue;
                string dst = Path.Combine(dstDir, name);
                if (File.Exists(dst) && Sha256Hex(file) == Sha256Hex(dst)) skipped++;
                else ops.Add(new KeyValuePair<string, string>(file, dst));
            }
            foreach (string dir in Directory.GetDirectories(srcDir))
            {
                string name = Path.GetFileName(dir);
                if (name == "node_modules" || name == ".git" || name == "dist-release") continue;
                CollectCopyOps(dir, Path.Combine(dstDir, name), ops, ref skipped);
            }
        }

        private static void CopyTreeRaw(string srcDir, string dstDir)
        {
            Directory.CreateDirectory(dstDir);
            foreach (string file in Directory.GetFiles(srcDir))
            {
                string name = Path.GetFileName(file);
                if (name.EndsWith(".sqlite", StringComparison.OrdinalIgnoreCase)) continue;
                File.Copy(file, Path.Combine(dstDir, name), true);
            }
            foreach (string dir in Directory.GetDirectories(srcDir))
            {
                string name = Path.GetFileName(dir);
                if (name == "node_modules" || name == ".git") continue;
                CopyTreeRaw(dir, Path.Combine(dstDir, name));
            }
        }

        private static void CopySingleWithRetry(string src, string dst)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(dst));
            for (int attempt = 1; attempt <= 4; attempt++)
            {
                try
                {
                    if (File.Exists(dst))
                    {
                        using (var fs = File.Open(dst, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                    }
                    File.Copy(src, dst, true);
                    return;
                }
                catch (IOException)
                {
                    if (attempt == 4) throw;
                    Thread.Sleep(60 * attempt);
                }
            }
        }

        private static string Sha256Hex(string filePath)
        {
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(filePath))
            {
                return BytesToHex(sha.ComputeHash(stream));
            }
        }

        private static string BytesToHex(byte[] hash)
        {
            var sb = new StringBuilder(64);
            foreach (byte b in hash) sb.Append(b.ToString("x2"));
            return sb.ToString();
        }

        internal static string BuildPreflightReport(Dictionary<string, string> opts)
        {
            string target = opts != null && opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : DefaultRuntimeDir();
            string dataDir = opts != null && opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : DefaultDataDir();
            string homeDir = opts != null && opts.ContainsKey("home") && !string.IsNullOrEmpty(opts["home"])
                ? Path.GetFullPath(opts["home"])
                : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

            var sb = new StringBuilder();
            sb.AppendLine("Diagnóstico inicial (somente leitura):");
            sb.AppendLine("• Runtime alvo: " + target + (Directory.Exists(target) ? " (presente)" : " (novo)"));

            string parentRoot = Directory.GetParent(dataDir) != null ? Directory.GetParent(dataDir).FullName : dataDir;
            bool hasLegacyDb = File.Exists(Path.Combine(dataDir, "events.sqlite")) || File.Exists(Path.Combine(parentRoot, "events.sqlite"));
            bool hasLegacyProjects = Directory.Exists(Path.Combine(parentRoot, "projects"));
            if (hasLegacyDb || hasLegacyProjects)
            {
                sb.AppendLine("• Acervo V4/V5 anterior detectado em " + parentRoot + " (será 100% preservado).");
            }

            string mcpPath = Path.Combine(homeDir, ".gemini", "config", "mcp_config.json");
            if (File.Exists(mcpPath))
            {
                try
                {
                    string mcpRaw = File.ReadAllText(mcpPath, Encoding.UTF8);
                    if (mcpRaw.Contains("\"magicarchive-pilot\""))
                        sb.AppendLine("• MCP legado (magicarchive-pilot) detectado em ~/.gemini/config/mcp_config.json.");
                }
                catch { }
            }

            string hostCfg = Path.Combine(homeDir, ".gemini", "config", "config.json");
            if (File.Exists(hostCfg))
            {
                try
                {
                    string cfgRaw = File.ReadAllText(hostCfg, Encoding.UTF8);
                    if (cfgRaw.Contains("\"magicarchive\""))
                        sb.AppendLine("• Registro anterior de plugin (plugins.magicarchive) detectado no host.");
                }
                catch { }
            }

            string compDir = Path.Combine(dataDir, "companion");
            bool ambiguousFound = false;
            if (Directory.Exists(compDir))
            {
                foreach (string f in Directory.GetFiles(compDir, "*.json"))
                {
                    try
                    {
                        string raw = File.ReadAllText(f, Encoding.UTF8);
                        if (raw.Contains("\"ambiguous\"") || raw.Contains("\"started\""))
                        {
                            ambiguousFound = true;
                            sb.AppendLine("! Recibo ambíguo detectado: " + Path.GetFileName(f));
                        }
                    }
                    catch { }
                }
            }

            if (ambiguousFound)
            {
                sb.AppendLine("→ Ação recomendada: feche execuções pendentes do Antigravity e clique em 'Recuperar registro do plugin'.");
            }
            else if (hasLegacyDb || hasLegacyProjects)
            {
                sb.AppendLine("→ Revise a migração antes de instalar a edição atual; o acervo não é alvo de remoção.");
            }
            else
            {
                sb.AppendLine("→ Nenhum alerta identificado neste relatório preliminar.");
            }
            return sb.ToString();
        }

        private static void WriteSetupJournal(string path, string state, string source, string target, string backup = null)
        {
            string body = new JavaScriptSerializer().Serialize(new {state=state,source=source,target=target,backup=backup,updatedAt=DateTime.UtcNow.ToString("o")});
            string pending=path+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                using(var fs=new FileStream(pending,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                    byte[] bytes=new UTF8Encoding(false).GetBytes(body+"\n");
                    fs.Write(bytes,0,bytes.Length);fs.Flush(true);
                }
                if(File.Exists(path))File.Replace(pending,path,null);else File.Move(pending,path);
            }finally{if(File.Exists(pending))File.Delete(pending);}
        }

        internal static string EscapeJson(string s)
        {
            return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n");
        }

        internal static string QuoteWin32Arg(string arg)
        {
            string s = arg ?? "";
            var sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in s)
            {
                if (c == '\\') backslashes++;
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    sb.Append('\\', backslashes);
                    sb.Append(c);
                    backslashes = 0;
                }
            }
            sb.Append('\\', backslashes * 2);
            sb.Append('"');
            return sb.ToString();
        }
    }

    // The installer is the pre-existing trusted local desktop boundary.
    // The agent/iframe never receives its credentials or a decision callback.
    // This is not an OS sandbox against processes already controlling this account.
    public sealed class HumanIntentDialog : Form
    {
        private readonly string pid, intent, data, runtime;
        private readonly Label heading = new Label { AutoSize=true, MaximumSize=new Size(690,0), Font=new Font("Segoe UI",14,FontStyle.Bold) };
        private readonly CheckBox advanced = new CheckBox { Text="Ver detalhes técnicos", AutoSize=true };
        private readonly CheckBox together = new CheckBox { AutoSize=true,Visible=false };
        private readonly List<Dictionary<string,object>> related=new List<Dictionary<string,object>>();
        private string summaryText="", technicalText="";
        private void ShowSummary(){
            details.Text=advanced.Checked?technicalText:summaryText;
            details.SelectionStart=0;details.ScrollToCaret();
        }
        private static string DescribeEffect(string op){
            switch(op){
                case "expedition.archive":return "A missão homologada vai para o histórico. Os arquivos do projeto permanecem como estão.";
                case "expedition.validate":return "Você confirma que o resultado da missão atende aos critérios. O arquivamento continua separado.";
                case "expedition.accept":return "A entrega será aceita e poderá liberar tarefas que dependem dela.";
                case "expedition.human.pass":return "Você declara que avaliou pessoalmente o critério e que ele foi cumprido.";
                case "expedition.human.fail":return "Você declara que o critério falhou. A entrega precisará de correção.";
                case "mage.projection.install":return "A definição do mago será instalada no projeto. O Antigravity ainda precisa reconhecer o agente.";
                case "native.run":return "O especialista receberá uma cópia dos arquivos permitidos para executar a tarefa.";
                case "task.authorize":return "O Arquimago poderá reservar a tarefa no escopo apresentado. Você ainda avaliará a entrega.";
                case "settings.preferences":return "As novas preferências valerão para as próximas operações deste projeto.";
                case "expedition.integration":return "As contribuições serão reunidas em uma área de revisão separada.";
                default:return "Confira o destino e o conteúdo antes de confirmar. Recusar mantém a operação sem autorização.";
            }
        }
        private readonly string challenge = Guid.NewGuid().ToString("N").Substring(0,8).ToUpperInvariant();
        private readonly TextBox details = new TextBox { Multiline=true, ReadOnly=true, ScrollBars=ScrollBars.Vertical, Dock=DockStyle.Fill };
        private readonly TextBox input = new TextBox { Width=160 };
        private readonly TextBox privateData = new TextBox { Multiline=true, ScrollBars=ScrollBars.Vertical, Dock=DockStyle.Fill, Height=130, Visible=false };
        private bool privateAuthoring;
        private readonly Label status = new Label { AutoSize=true, MaximumSize=new Size(620,0) };
        private readonly Button approve = new Button { Text="Autorizar tarefa", AutoSize=true, Enabled=false };
        private readonly Button decline = new Button { Text="Recusar solicitação", AutoSize=true, Enabled=false };
        private readonly Button reload = new Button { Text="Atualizar estado", AutoSize=true };
        private readonly Button close = new Button { Text="Fechar", AutoSize=true };
        private string previewHash;
        private string decisionNonce;
        private int revision;
        private bool busy;
        private bool pending;

        public HumanIntentDialog(string projectId,string intentId,string dataDir,string runtimeDir)
        {
            pid=projectId;intent=intentId;data=dataDir;runtime=runtimeDir;
            Text="MagicArchive · Revisar pedido"; Width=760; Height=620; Font=new Font("Segoe UI",10);
            MinimumSize=new Size(520,440); StartPosition=FormStartPosition.CenterScreen;
            var root=new TableLayoutPanel { Dock=DockStyle.Fill, Padding=new Padding(16), ColumnCount=1, RowCount=5 };
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.Percent,100));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.Controls.Add(heading,0,0);
            details.Font=new Font("Segoe UI",11); root.Controls.Add(details,0,1);
            advanced.CheckedChanged+=(s,e)=>ShowSummary();
            var actions=new FlowLayoutPanel{Dock=DockStyle.Fill, AutoSize=true, WrapContents=true};
            actions.Controls.Add(new Label{Text="Digite "+challenge+" para autorizar:",AutoSize=true});
            actions.Controls.Add(input); actions.Controls.Add(advanced); actions.Controls.Add(together); actions.Controls.Add(approve); actions.Controls.Add(decline); actions.Controls.Add(reload); actions.Controls.Add(close);
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.Controls.Add(privateData,0,2);root.Controls.Add(actions,0,3); root.Controls.Add(status,0,4); Controls.Add(root);
            input.TextChanged+=(s,e)=>UpdateButtons(); privateData.TextChanged+=(s,e)=>UpdateButtons();
            approve.Click+=async(s,e)=>{if(input.Text.Trim()!=challenge||!pending||busy)return;await Decide("approve");};
            decline.Click+=async(s,e)=>{if(pending&&!busy)await Decide("decline");};
            reload.Click+=async(s,e)=>await LoadPreview();
            close.Click+=(s,e)=>{if(!busy)Close();};
            Shown+=async(s,e)=>{TopMost=true;BringToFront();Activate();TopMost=false;await LoadPreview();};
            FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        }
        private void UpdateButtons()
        {
            approve.Enabled=!busy&&pending&&input.Text.Trim()==challenge&&(!privateAuthoring||!string.IsNullOrWhiteSpace(privateData.Text));
            decline.Enabled=!busy&&pending; reload.Enabled=!busy; close.Enabled=!busy;
        }
        private Dictionary<string,object> Call(string decision,string expected,int rev,string nonce=null,string privateText=null,string otherId=null)
        {
            string module=new Uri(Path.Combine(runtime,"scripts","human-intent-local.mjs")).AbsoluteUri;
            string code="import {localHumanIntent} from "+new JavaScriptSerializer().Serialize(module)+"; const [dataDir,projectId,intentId,decision,previewHash,revision]=process.argv.slice(1); const {readFileSync}=await import(\'node:fs\'); const envelope=JSON.parse(readFileSync(0,\'utf8\')); const decisionNonce=envelope.nonce; const privateInput=envelope.privateText?JSON.parse(envelope.privateText):null; try { console.log(JSON.stringify(await localHumanIntent({dataDir,projectId,intentId,decision:decision||null,previewHash,expectedRevision:Number(revision),decisionNonce,privateInput}))); } catch { console.error('LOCAL_INTENT_FAILED'); process.exitCode=1; }";
            var args=new List<string>{"--input-type=module","-e",Program.QuoteWin32Arg(code),"--",Program.QuoteWin32Arg(data),Program.QuoteWin32Arg(pid),Program.QuoteWin32Arg(otherId??intent),Program.QuoteWin32Arg(decision??""),Program.QuoteWin32Arg(expected??""),rev.ToString(System.Globalization.CultureInfo.InvariantCulture)};
            var result=Program.RunNodeCommand(args,new JavaScriptSerializer().Serialize(new { nonce=nonce??"",privateText=privateText??"" }));
            if(result.ExitCode!=0)throw new InvalidOperationException("Core indisponível, autorização recusada ou versão alterada. Atualize o estado; não repita às cegas.");
            return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(result.Stdout);
        }
        private void Render(Dictionary<string,object> value)
        {
            if(!value.ContainsKey("projectId")||!value.ContainsKey("intentId")||Convert.ToString(value["projectId"])!=pid||Convert.ToString(value["intentId"])!=intent)throw new InvalidOperationException("Projeto ou intenção divergente.");
            previewHash=Convert.ToString(value["previewHash"]); revision=Convert.ToInt32(value["revision"]);
            decisionNonce=value.ContainsKey("decisionNonce")?Convert.ToString(value["decisionNonce"]):null;
            pending=Convert.ToString(value["state"])=="pending"&&value.ContainsKey("decisionAllowed")&&Convert.ToBoolean(value["decisionAllowed"])&&!string.IsNullOrEmpty(decisionNonce);
            var p=value["preview"] as Dictionary<string,object>;
            if(p==null)throw new InvalidOperationException("Prévia indisponível.");
            var text=new StringBuilder();
            text.AppendLine("Projeto: "+pid);
            string operation=p.ContainsKey("operationKind")?Convert.ToString(p["operationKind"]):"";
            string operationLabel=operation=="diagnostics.reconcile_readonly"?"Descartar resultado de consulta interrompida (sem reverter arquivos)":operation=="settings.preferences"?"Registrar preferências de operação (não concede permissões)":operation=="settings.metrics"?"Alterar consentimento de métricas":operation=="settings.invocations"?"Alterar consentimento de observações de invocação":operation=="academy.baseline"?"Arquivar bytes de referência":operation=="academy.suite.prepare"?"Preparar suíte privada de avaliação estática":operation=="forge.suite.prepare"?"Preparar suíte privada de ensaio":operation=="academy.eval.trial"?"Avaliar versão exata com suíte reservada":operation=="academy.gate.prepare"?"Preparar gate de graduação":operation=="academy.link.tool"?"Vincular experiência a ferramenta candidata":operation=="academy.curate"?"Registrar curadoria da experiência":operation=="academy.successor"?"Preparar candidata sem ativar":operation=="academy.candidate.approve"?"Aprovar versão avaliada":operation=="academy.candidate.install"?"Instalar versão avaliada":operation=="academy.candidate.rollback"?"Restaurar versão anterior":operation=="academy.candidate.activate"?"Registrar descoberta humana, não prova nativa":operation=="academy.gate.review"?"Revisar evidências estáticas":operation=="academy.gate.variants"?"Preparar variantes isoladas":operation=="academy.gate.protocol"?"Fixar protocolo comportamental":operation=="academy.gate.observe"?"Registrar observações humanas":operation=="academy.gate.final"?"Revisar evidência comportamental":operation=="forge.disposition"?"Quarentena ou retirada de ferramenta":operation=="forge.promote"?"Registrar promoção ao Arsenal após prova atual de isolamento":operation=="forge.trial"?"Executar ensaio isolado de ferramenta":operation=="forge.use.review"?"Revisar fonte, licença e entrada de missão":operation=="forge.use.execute"?"Executar uso único autorizado em sandbox":operation=="foundation.evolution.apply"?"Aplicar evolução localizada e preservar entidades não afetadas":operation=="foundation.evolution.rollback"?"Reverter evolução localizada sem sobrescrever alterações posteriores":operation=="foundation.evolution.reject"?"Rejeitar proposta de evolução":operation=="foundation.decision"?"Registrar decisão sobre proposta da Fundação":operation=="foundation.approve"?"Aprovar proposta e prévia exatas da Fundação":operation=="foundation.materialize"?"Enfileirar materialização aprovada da Fundação":operation=="foundation.activate"?"Registrar descoberta observada (não prova execução nativa)":operation=="task.authorize"?"Autorizar reserva cooperativa de tarefa":operation=="mage.ascension.approve"?"Aprovar proposta de ascensão (não materializa o mago)":operation=="mage.ascension.activate"?"Ativar definição permanente no catálogo (não instala Custom Agent)":operation=="mage.ascension.rollback"?"Retirar definição permanente do catálogo (preserva genealogia)":operation=="mage.projection.install"?"Instalar projeção candidata de Custom Agent (descoberta pendente)":operation=="mage.projection.rollback"?"Reverter projeção preservando alterações humanas":operation=="council.review.attest"?"Atestar parecer humano com evidências (não é identidade de agente nativo)":operation=="native.run"?"Executar consulta isolada no Antigravity CLI (envia somente contexto aprovado; sem escrita no projeto)":operation=="native.cancel"?"Solicitar interrupção do processo local conhecido":operation=="native.reconcile"?"Reconhecer efeito incerto sem repetir execução":operation=="expedition.contribution"?"Aplicar contribuição de código exata na worktree isolada (não altera projeto registrado ou main)":operation=="expedition.integration"?"Integrar contribuições em worktree isolada para revisão (não altera main)":operation=="expedition.resume"?"Retomar missão após recuperação":operation=="expedition.release"?"Liberar reserva sem reverter arquivos":operation=="expedition.reject"?"Rejeitar tentativa revisada sem apagar trabalho":operation=="expedition.preserve"?"Preservar worktree interrompida para inspeção":operation=="expedition.replan"?"Aprovar novo plano/failover da missão":operation=="expedition.unity.compile"?"Compilar Unity em worktree confiável (UPM batchmode; não executa testes)":operation=="expedition.unity.editmode"?"Executar testes Unity EditMode na worktree confiável":operation=="expedition.unity.playmode"?"Executar testes Unity PlayMode na worktree confiável":operation=="expedition.accept"?"Aceitar tarefa sobre evidências atuais":operation=="expedition.human.pass"?"Atestar critério humano aprovado":operation=="expedition.human.fail"?"Atestar critério humano reprovado":operation=="expedition.validate"?"Homologar missão inteira (sem merge)":operation=="expedition.unity.probe"?"Diagnosticar capacidades Unity; não compilar nem executar testes":operation=="expedition.publish"?"Criar branch local de revisão; não mesclar na main":operation=="expedition.reconcile"?"Reconhecer compensação incerta sem repetir efeito":operation=="expedition.archive"?"Arquivar missão já homologada":operation=="council.resolve"?"Registrar decisão do Conselho (não aceita a tarefa)":null;
            privateAuthoring=pending&&(operation=="forge.suite.prepare"||operation=="academy.suite.prepare"); privateData.Visible=privateAuthoring;
            if(privateAuthoring){text.AppendLine("Dados privados: preencha JSON na caixa inferior. Os casos não serão publicados no App."); if(string.IsNullOrWhiteSpace(privateData.Text))privateData.Text=operation=="forge.suite.prepare"?"{\"cases\":[]}":"{\"description\":\"\",\"cases\":[]}";}
            if(operationLabel==null){pending=false;throw new InvalidOperationException("Operação não reconhecida.");}
            approve.Text="Confirmar decisão";
            text.AppendLine("Operação: "+operationLabel);
            foreach(string key in new string[]{"targetId","targetRevision","targetHash","targetPermanentId","activationPreview","definitionHash","projection","foundation","foundationInput","learning","learningInput","nativeRun","contribution","integration","control","tier","question","outcome","decision","criteriaUsed","evidenceRefs"})
                if(p.ContainsKey(key))text.AppendLine(key+": "+new JavaScriptSerializer().Serialize(p[key]));
            foreach(string key in new string[]{"missionId","taskId","planVersion","planHash","missionRevision","baselineHash","computedRisk","expectedCurrentApprovalId","currentApprovalHash","policyVersion","policyDigest","reason"})
                if(p.ContainsKey(key))text.AppendLine(key+": "+Convert.ToString(p[key]));
            text.AppendLine("Hash da prévia: "+previewHash);
            text.AppendLine("Estado: "+Convert.ToString(value["state"]));
            if(value.ContainsKey("receipt")&&value["receipt"]!=null)text.AppendLine("Recibo: "+new JavaScriptSerializer().Serialize(value["receipt"]));
            if(value.ContainsKey("effect")&&value["effect"]!=null)text.AppendLine("Efeito de projeção: "+new JavaScriptSerializer().Serialize(value["effect"]));
            if(value.ContainsKey("privateReview")&&value["privateReview"]!=null)text.AppendLine("REVISÃO PRIVADA LOCAL (fonte/licença/casos): "+new JavaScriptSerializer().Serialize(value["privateReview"]));
            heading.Text=operationLabel;
            var summary=new StringBuilder();
            summary.AppendLine(DescribeEffect(operation)).AppendLine();
            summary.AppendLine("Projeto  "+pid);
            foreach(string field in new string[]{"missionId","taskId","targetId","targetRevision","planVersion"}){
                if(!p.ContainsKey(field)||p[field]==null)continue;
                string label=field=="missionId"?"Missão":field=="taskId"?"Tarefa":field=="targetId"?"Destino":field=="planVersion"?"Versão do plano":"Revisão";
                summary.AppendLine(label+"  "+Convert.ToString(p[field]));
            }
            if(p.ContainsKey("computedRisk")){
                string risk=Convert.ToString(p["computedRisk"]);
                summary.AppendLine("Risco  "+(risk=="R4"?"Crítico":risk=="R3"?"Alto":risk=="R2"?"Moderado":risk=="R1"?"Baixo":"Ver detalhes"));
            }
            if(value.ContainsKey("expiresAt")&&pending){
                DateTime end=new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddMilliseconds(Convert.ToDouble(value["expiresAt"])).ToLocalTime();
                summary.AppendLine("Disponível até "+end.ToString("HH:mm:ss"));
            }
            if(p.ContainsKey("reason"))summary.AppendLine().AppendLine("Motivo informado pelo solicitante").AppendLine(Convert.ToString(p["reason"]));

            foreach(string section in new string[]{"control","learning","projection","foundation","learningInput"}){
                var obj=p.ContainsKey(section)?p[section] as Dictionary<string,object>:null;
                if(obj==null)continue;
                foreach(var pair in new Dictionary<string,string>{{"criterionId","Critério"},{"taskId","Tarefa"},{"missionId","Missão"},{"outcome","Resultado"},{"specialistId","Mago"},{"enabled","Ativar"},{"title","Título"},{"name","Nome"}})
                    if(obj.ContainsKey(pair.Key)&&obj[pair.Key]!=null)summary.AppendLine(pair.Value+"  "+Convert.ToString(obj[pair.Key]));
                if(operation=="settings.preferences"&&obj.ContainsKey("after")){
                    var next=obj["after"] as Dictionary<string,object>;
                    if(next==null)throw new InvalidOperationException("Revise as preferências.");
                    string profile=Convert.ToString(next["autonomy"]);
                    summary.AppendLine("Autonomia  "+(profile=="custom"?"Personalizado":profile=="autonomous"?"Autônomo":profile=="supervised"?"Supervisionado":profile=="balanced"?"Equilibrado":"Expedição"));
                    summary.AppendLine(next.ContainsKey("archiveUntil")?"Permitir ao Arquimago arquivar missões já homologadas deste projeto até "+new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddMilliseconds(Convert.ToDouble(next["archiveUntil"])).ToLocalTime().ToString("g"):"Arquivamento exige confirmação individual ou em grupo.");
                }
            }
            related.Clear();together.Checked=false;
            if(pending&&value.ContainsKey("related")&&(operation=="expedition.archive"||operation=="mage.projection.install")){
                foreach(var item in (System.Collections.IEnumerable)value["related"]){
                    var entry=(Dictionary<string,object>)item;
                    var preview=(Dictionary<string,object>)entry["preview"];
                    if(Convert.ToString(entry["projectId"])!=pid||Convert.ToString(preview["operationKind"])!=operation)throw new InvalidOperationException("Grupo divergente.");
                    if(related.Count==0)summary.AppendLine().AppendLine("Outros pedidos disponíveis para a mesma ação");
                    summary.AppendLine("• "+Convert.ToString(preview["targetId"])+"  ·  revisão "+Convert.ToString(preview["targetRevision"]));
                    text.AppendLine(new JavaScriptSerializer().Serialize(preview));
                    related.Add(entry);
                }
            }
            together.Visible=related.Count>0;
            together.Text="Ao confirmar, incluir os outros "+related.Count+" pedidos listados";
            technicalText=text.ToString();summaryText=summary.ToString();
            advanced.Checked=privateAuthoring||value.ContainsKey("privateReview");
            ShowSummary();
            status.Text=pending?"A decisão se aplica exclusivamente à operação e versão exibidas.":"Pedido encerrado ou expirado. Consulte os detalhes para conferir o resultado.";
            input.Clear(); UpdateButtons();
        }
        private async Task LoadPreview()
        {
            if(busy)return; busy=true;pending=false;UpdateButtons();heading.Text="Revisar pedido";status.Text="Conferindo a versão atual…";
            try{Render(await Task.Run(()=>Call(null,null,0)));}
            catch(Exception ex){status.Text=ex.Message;}
            finally{busy=false;UpdateButtons();}
        }
        private async Task Decide(string choice)
        {
            busy=true;pending=false;UpdateButtons();status.Text="Registrando decisão no Core...";
            string expected=previewHash;int rev=revision;string nonce=decisionNonce;
            try{
                string privateText=choice=="approve"&&privateAuthoring?privateData.Text:null;
                var group=choice=="approve"&&together.Checked?related.ToArray():new Dictionary<string,object>[0];
                var result=await Task.Run(()=>Call(choice,expected,rev,nonce,privateText)); privateData.Clear();
                Render(result);
                if(group.Length>0){
                    int recorded=0;
                    foreach(var entry in group){
                        try{
                            var id=Convert.ToString(entry["intentId"]);
                            var response=await Task.Run(()=>Call("approve",Convert.ToString(entry["previewHash"]),Convert.ToInt32(entry["revision"]),Convert.ToString(entry["decisionNonce"]),null,id));
                            if(Convert.ToString(response["state"])=="approved")recorded++;
                        }catch{break;}
                    }
                    status.Text="Confirmações adicionais registradas: "+recorded+" de "+group.Length+". Confira o resultado de cada operação na Biblioteca.";
                    return;
                }
                if(Convert.ToString(result["state"])=="approved"||Convert.ToString(result["state"])=="declined"){busy=false;DialogResult=DialogResult.OK;}
            }catch(Exception ex){status.Text=ex.Message+" Use Atualizar estado para recuperar o recibo.";}
            finally{busy=false;UpdateButtons();}
        }
    }

    public sealed class ConsentConfirmDialog : Form
    {
        private readonly string _challengeCode;

        public ConsentConfirmDialog(string projectId, string rootPath, string dataDir, string runtimeDir, string action, string proposalHash)
        {
            _challengeCode = Guid.NewGuid().ToString("N").Substring(0, 6).ToUpperInvariant();
            Text = "MagicArchive · Confirmação Humana Interativa";
            Width = 580;
            Height = 360;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 22, 34);
            ForeColor = Color.FromArgb(236, 226, 198);

            var info = new Label
            {
                Location = new Point(20, 18),
                Width = 525,
                Height = 145,
                Text = "Confirme visualmente a autorização deste projeto local:\r\n\r\n" +
                       "Projeto ID: " + projectId + "\r\n" +
                       "Diretório raiz: " + rootPath + "\r\n" +
                       "Ação: " + action + (string.IsNullOrEmpty(proposalHash) ? "" : ("\r\nProposalHash: " + proposalHash)) + "\r\n\r\n" +
                       "Para confirmar, digite o código humano: " + _challengeCode
            };
            var input = new TextBox { Location = new Point(20, 175), Width = 220, Font = new Font("Consolas", 12, FontStyle.Bold) };
            var btnOk = new Button { Text = "Autorizar Localmente", Location = new Point(20, 220), Width = 200, Height = 36 };
            var btnCancel = new Button { Text = "Cancelar", Location = new Point(235, 220), Width = 140, Height = 36 };
            var status = new Label { Location = new Point(20, 268), Width = 525, Height = 40, ForeColor = Color.FromArgb(242, 184, 87) };

            btnCancel.Click += (s, e) => { DialogResult = DialogResult.Cancel; Close(); };
            btnOk.Click += (s, e) =>
            {
                if (!string.Equals((input.Text ?? "").Trim(), _challengeCode, StringComparison.OrdinalIgnoreCase))
                {
                    status.Text = "Código de desafio incorreto.";
                    return;
                }
                btnOk.Enabled = false;
                status.Text = "Confirmando autorização e iniciando Core local...";
                Application.DoEvents();
                try
                {
                    string bootstrapJs = Path.Combine(runtimeDir, "scripts", "project-bootstrap.mjs");
                    if (!File.Exists(bootstrapJs)) bootstrapJs = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "scripts", "project-bootstrap.mjs");
                    string resolvedRuntime = Path.GetDirectoryName(Path.GetDirectoryName(bootstrapJs));
                    string actJs = Path.Combine(resolvedRuntime, "apps", "local-service", "services", "project-activation.mjs");
                    string migJs = Path.Combine(resolvedRuntime, "apps", "local-service", "migrations.mjs");
                    string setupRuntimeJs = Path.Combine(resolvedRuntime, "scripts", "setup-runtime.mjs");
                    string script =
                        "import { DatabaseSync } from 'node:sqlite'; import { join } from 'node:path'; " +
                        "import { applyMigrations } from " + ToJsUri(migJs) + "; " +
                        "import { openProjectActivations } from " + ToJsUri(actJs) + "; " +
                        "import { confirmActivationFromTrustedLocalUi, resolveWorkspaceProjectId } from " + ToJsUri(bootstrapJs) + "; " +
                        "import { ensureCoreStartedAndVerified } from " + ToJsUri(setupRuntimeJs) + "; " +
                        "const d = process.env.MA_C_DATA, pid = process.env.MA_C_PID, root = process.env.MA_C_ROOT, prop = process.env.MA_C_PROP || null, act = process.env.MA_C_ACT || 'activate_project', rt = process.env.MA_C_RUNTIME; " +
                        "resolveWorkspaceProjectId(d,root,pid); const db = new DatabaseSync(join(d, 'events.sqlite')); applyMigrations(db); " +
                        "const a = openProjectActivations(db, { dataDir: d }); " +
                        "const req = a.beginConsentRequest(pid, root, { action: act, proposalHash: prop }); db.close(); " +
                        "const out = confirmActivationFromTrustedLocalUi({ dataDir: d, projectId: pid, workspaceRoot: root, consentNonce: req.consentNonce, expectedProposalHash: prop }); " +
                        "try { out.coreBoot = await ensureCoreStartedAndVerified({ runtimeDir: rt, dataDir: d, port: out.port || 47831 }); } " +
                        "catch (ce) { out.coreBoot = { verified: false, error: ce && ce.message ? ce.message : String(ce) }; } " +
                        "console.log(JSON.stringify(out));";

                    var psi = new ProcessStartInfo("node", "--input-type=module -e " + Program.QuoteWin32Arg(script))
                    {
                        UseShellExecute = false,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        CreateNoWindow = true
                    };
                    psi.EnvironmentVariables["MA_C_DATA"] = dataDir;
                    psi.EnvironmentVariables["MA_C_PID"] = projectId;
                    psi.EnvironmentVariables["MA_C_ROOT"] = rootPath;
                    psi.EnvironmentVariables["MA_C_PROP"] = proposalHash ?? "";
                    psi.EnvironmentVariables["MA_C_ACT"] = action ?? "activate_project";
                    psi.EnvironmentVariables["MA_C_RUNTIME"] = resolvedRuntime;
                    using (var p = Process.Start(psi))
                    {
                        string stdout = p.StandardOutput.ReadToEnd();
                        string stderr = p.StandardError.ReadToEnd();
                        p.WaitForExit(60000);
                        if (p.ExitCode == 0)
                        {
                            Console.WriteLine(stdout);
                            DialogResult = DialogResult.OK;
                            Close();
                        }
                        else
                        {
                            status.Text = "Falha na confirmação: " + (string.IsNullOrEmpty(stderr) ? stdout : stderr);
                        }
                    }
                }
                finally
                {
                    if (!IsDisposed) btnOk.Enabled = true;
                }
            };

            info.ForeColor = Color.FromArgb(236,226,198);
            foreach (var btn in new Button[]{btnOk,btnCancel}) {
                btn.UseVisualStyleBackColor=false; btn.FlatStyle=FlatStyle.Flat;
                btn.BackColor=Color.FromArgb(44,50,68); btn.ForeColor=Color.FromArgb(245,240,224);
                btn.FlatAppearance.BorderColor=Color.FromArgb(142,151,172);
            }
            Controls.AddRange(new Control[] { info, input, btnOk, btnCancel, status });
        }

        private static string ToJsUri(string p)
        {
            return "'" + new Uri(Path.GetFullPath(p)).AbsoluteUri + "'";
        }
    }

    public sealed class AdvancedLocalForm : Form
    {
        private readonly Dictionary<string,string> opts;
        private readonly ComboBox groups,actions,projects;
        private readonly FlowLayoutPanel fields;
        private readonly TextBox output;
        private readonly Label status;
        private readonly Button prepare,execute,save;
        private readonly List<Dictionary<string,object>> catalog=new List<Dictionary<string,object>>();
        private readonly Dictionary<string,Control> inputs=new Dictionary<string,Control>();
        private Dictionary<string,object> selected,preparedRequest;
        private string previewHash;
        private bool busy,filling,privateReceipt;
        private sealed class Choice {
            public string Id,Title;
            public Choice(string id,string title){Id=id;Title=title;}
            public override string ToString(){return Title;}
        }
        public AdvancedLocalForm(Dictionary<string,string> options)
        {
            opts=new Dictionary<string,string>(options);
            Text="MagicArchive · Operações avançadas locais";Width=1020;Height=800;MinimumSize=new Size(760,580);StartPosition=FormStartPosition.CenterScreen;
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=6,Padding=new Padding(12)};
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,64));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,68));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent,45));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,44));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,36));layout.RowStyles.Add(new RowStyle(SizeType.Percent,55));Controls.Add(layout);
            layout.Controls.Add(new Label{Dock=DockStyle.Fill,Text="Superfície local reservada ao criador. Consulte os registros atuais antes de preencher revisões e hashes. Escritas exigem prévia e confirmação; o Core mantém todos os gates. Não compartilhe descritores privados de pareamento."},0,0);
            var top=new FlowLayoutPanel{Dock=DockStyle.Fill};projects=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=230};groups=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=180};actions=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=400};
            top.Controls.Add(new Label{Text="Projeto",AutoSize=true});top.Controls.Add(projects);top.Controls.Add(new Label{Text="Área",AutoSize=true});top.Controls.Add(groups);top.Controls.Add(actions);layout.Controls.Add(top,0,1);
            fields=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true};layout.Controls.Add(fields,0,2);
            var bar=new FlowLayoutPanel{Dock=DockStyle.Fill};prepare=new Button{Text="Consultar / preparar prévia",AutoSize=true};execute=new Button{Text="Confirmar prévia exata",AutoSize=true,Enabled=false};save=new Button{Text="Salvar recibo local",AutoSize=true,Enabled=false};
            bar.Controls.AddRange(new Control[]{prepare,execute,save});layout.Controls.Add(bar,0,3);
            status=new Label{Dock=DockStyle.Fill,Text="Carregando catálogo local..."};layout.Controls.Add(status,0,4);
            output=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,WordWrap=false,ScrollBars=ScrollBars.Both};layout.Controls.Add(output,0,5);
            projects.SelectedIndexChanged+=(s,e)=>InvalidatePreview();groups.SelectedIndexChanged+=(s,e)=>FillActions();actions.SelectedIndexChanged+=(s,e)=>FillFields();
            prepare.Click+=async(s,e)=>await Prepare();execute.Click+=async(s,e)=>await ExecutePrepared();save.Click+=(s,e)=>SaveReceipt();
            FormClosing+=(s,e)=>{if(busy){e.Cancel=true;status.Text="Operação ativa; mantenha a janela aberta.";}};Shown+=async(s,e)=>await LoadCatalog();
        }
        private static JavaScriptSerializer Serializer(){return new JavaScriptSerializer{MaxJsonLength=32*1024*1024};}
        private void InvalidatePreview(){if(filling)return;preparedRequest=null;previewHash=null;UpdateButtons();}
        private void UpdateButtons(){projects.Enabled=groups.Enabled=actions.Enabled=fields.Enabled=!busy;prepare.Enabled=!busy&&selected!=null&&projects.SelectedItem!=null;execute.Enabled=!busy&&preparedRequest!=null&&previewHash!=null;save.Enabled=!busy&&!string.IsNullOrEmpty(output.Text)&&preparedRequest==null;}
        private async Task<Dictionary<string,object>> Call(Dictionary<string,object> q){
            var result=await Task.Run(()=>Program.RunAdvancedLocal(opts,q));
            if(result.ExitCode!=0)throw new InvalidOperationException(string.IsNullOrEmpty(result.Stderr)?"Operação não confirmada.":result.Stderr);
            return Serializer().Deserialize<Dictionary<string,object>>(result.Stdout);
        }
        private async Task LoadCatalog(){
            busy=true;UpdateButtons();
            try{
                string data=opts.ContainsKey("data")?Path.GetFullPath(opts["data"]):Program.DefaultDataDir();
                string configDir=Path.Combine(data,"projects");string pin=opts.ContainsKey("project-id")?opts["project-id"]:null;
                if(Directory.Exists(configDir))foreach(string path in Directory.GetFiles(configDir,"project-*.json")){
                    string id=Path.GetFileNameWithoutExtension(path);
                    if(!System.Text.RegularExpressions.Regex.IsMatch(id,@"^project-[a-f0-9]{16}$")||(pin!=null&&id!=pin))continue;
                    projects.Items.Add(new Choice(id,id));
                }
                if(projects.Items.Count>0)projects.SelectedIndex=0;
                var result=await Call(new Dictionary<string,object>{{"mode","catalog"}});
                foreach(object item in (System.Collections.IEnumerable)result["actions"])catalog.Add((Dictionary<string,object>)item);
                foreach(var a in catalog){string group=Convert.ToString(a["group"]);if(!groups.Items.Contains(group))groups.Items.Add(group);}
                if(groups.Items.Count>0)groups.SelectedIndex=0;
                status.Text=projects.Items.Count==0?"Nenhum projeto local autorizado encontrado.":"Escolha uma consulta ou operação.";
            }catch(Exception ex){status.Text=ex.Message;}
            finally{busy=false;UpdateButtons();}
        }
        private void FillActions(){
            filling=true;actions.Items.Clear();
            foreach(var a in catalog)if(Convert.ToString(a["group"])==Convert.ToString(groups.SelectedItem))actions.Items.Add(new Choice(Convert.ToString(a["id"]),Convert.ToString(a["title"])));
            filling=false;if(actions.Items.Count>0)actions.SelectedIndex=0;else FillFields();
        }
        private void FillFields(){
            filling=true;foreach(Control c in fields.Controls){}while(fields.Controls.Count>0){Control c=fields.Controls[0];fields.Controls.RemoveAt(0);c.Dispose();}
            inputs.Clear();selected=null;var choice=actions.SelectedItem as Choice;
            if(choice!=null)selected=catalog.Find(a=>Convert.ToString(a["id"])==choice.Id);
            if(selected!=null)foreach(object item in (System.Collections.IEnumerable)selected["fields"]){
                var f=(Dictionary<string,object>)item;string key=Convert.ToString(f["key"]),type=Convert.ToString(f["type"]);bool optional=Convert.ToBoolean(f["optional"]);
                var row=new TableLayoutPanel{Width=Math.Max(630,fields.ClientSize.Width-32),Height=type=="json"||type=="text"?76:35,ColumnCount=2};
                row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,220));row.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
                row.Controls.Add(new Label{Text=key+" · "+(type=="json"?"JSON":type.StartsWith("enum=")?"opção":type)+(optional?" (opcional)":""),Dock=DockStyle.Fill},0,0);
                Control editor;
                if(type=="bool"||type.StartsWith("enum=")){
                    var combo=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Dock=DockStyle.Top};if(optional)combo.Items.Add("");
                    foreach(string v in type=="bool"?new string[]{"false","true"}:type.Substring(5).Split(','))combo.Items.Add(v);
                    if(combo.Items.Count>0)combo.SelectedIndex=0;combo.SelectedIndexChanged+=(s,e)=>InvalidatePreview();editor=combo;
                }else{
                    var txt=new TextBox{Dock=DockStyle.Fill,Multiline=type=="json"||type=="text",ScrollBars=type=="json"||type=="text"?ScrollBars.Vertical:ScrollBars.None};txt.TextChanged+=(s,e)=>InvalidatePreview();editor=txt;
                }
                editor.AccessibleName=key;inputs[key]=editor;row.Controls.Add(editor,1,0);fields.Controls.Add(row);
            }
            filling=false;InvalidatePreview();
        }
        private Dictionary<string,object> Request(){
            var values=new Dictionary<string,object>();var project=(Choice)projects.SelectedItem;
            foreach(object item in (System.Collections.IEnumerable)selected["fields"]){
                var f=(Dictionary<string,object>)item;string key=Convert.ToString(f["key"]),type=Convert.ToString(f["type"]);string v=inputs[key].Text.Trim();
                if(v.Length==0&&Convert.ToBoolean(f["optional"]))continue;
                if(v.Length==0)throw new InvalidOperationException("Preencha "+key);
                if(type=="int"){long n;if(!long.TryParse(v,out n)||n<0)throw new InvalidOperationException("Número inválido: "+key);values[key]=n;}
                else if(type=="bool")values[key]=v=="true";
                else if(type=="json")values[key]=Serializer().DeserializeObject(v);
                else values[key]=v;
            }
            return new Dictionary<string,object>{{"projectId",project.Id},{"action",selected["id"]},{"values",values}};
        }
        private async Task Prepare(){
            if(busy||selected==null)return;InvalidatePreview();busy=true;privateReceipt=false;output.Clear();UpdateButtons();
            try{
                var q=Request();
                if(Convert.ToString(selected["method"])=="GET"){
                    q["mode"]="execute";var result=await Call(q);ShowResult(result);return;
                }
                q["mode"]="preview";var preview=await Call(q);
                previewHash=Convert.ToString(preview["previewHash"]);preparedRequest=q;
                // Pairing import contains a private descriptor: keep it only in local fields;
                // confirmation must still be exact and bound to its digest.
                if(Convert.ToString(q["action"])=="shared.import")output.Text="Importar descritor privado informado localmente.\r\nHash da prévia: "+previewHash;
                else output.Text=Serializer().Serialize(preview);
                status.Text="Revise os argumentos e o efeito. Nenhuma escrita foi realizada.";
            }catch(Exception ex){status.Text=ex.Message;preparedRequest=null;previewHash=null;}
            finally{busy=false;UpdateButtons();}
        }
        private async Task ExecutePrepared(){
            if(busy||preparedRequest==null||previewHash==null)return;
            var q=new Dictionary<string,object>(preparedRequest);string hash=previewHash;
            if(MessageBox.Show("Confirma a operação "+Convert.ToString(selected["title"])+" no projeto "+Convert.ToString(q["projectId"])+"?\r\nPrévia: "+hash+"\r\nOs gates e revisões serão verificados pelo Core.","Confirmação local",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return;
            InvalidatePreview();busy=true;UpdateButtons();
            try{q["mode"]="execute";q["expectedPreviewHash"]=hash;q["localConfirmed"]=true;var result=await Call(q);ShowResult(result);}
            catch(Exception ex){status.Text="Efeito não confirmado. Consulte o estado antes de repetir. "+ex.Message;}
            finally{busy=false;UpdateButtons();}
        }
        private void ShowResult(Dictionary<string,object> result){
            privateReceipt=Convert.ToString(result["action"])=="shared.issue";
            output.Text=Serializer().Serialize(result);status.Text=Convert.ToBoolean(result["ok"])?"Resposta recebida do Core. Consulte o estado real do recibo.":"Core recusou a solicitação. Revise o resultado.";
        }
        private void SaveReceipt(){
            if(busy||string.IsNullOrWhiteSpace(output.Text))return;
            if(privateReceipt&&MessageBox.Show("O descritor contém credenciais. Guarde em local privado e use canal seguro; não envie ao chat.","Recibo privado",MessageBoxButtons.OKCancel,MessageBoxIcon.Warning)!=DialogResult.OK)return;
            using(var dialog=new SaveFileDialog{Filter="JSON (*.json)|*.json",FileName=privateReceipt?"magicarchive-pairing.private.json":"magicarchive-receipt.json",OverwritePrompt=true}){
                if(dialog.ShowDialog(this)==DialogResult.OK){try{string content=output.Text;if(privateReceipt){var receipt=Serializer().Deserialize<Dictionary<string,object>>(content);content=Serializer().Serialize(receipt["result"]);}File.WriteAllText(dialog.FileName,content,new UTF8Encoding(false));status.Text="Recibo salvo localmente.";}catch(Exception ex){status.Text=ex.Message;}}
            }
        }
    }

    public sealed class ProjectNotesDialog : Form {
        readonly Dictionary<string,string> opts;
        readonly string data;
        readonly CheckBox automatic=new CheckBox{Text="Salvar missões homologadas no projeto ao arquivar",AutoSize=true,Checked=true,Enabled=false};
        readonly Button pick=new Button{Text="Escolher pasta do projeto",AutoSize=true};
        readonly ComboBox missions=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Dock=DockStyle.Fill};
        readonly TextBox note=new TextBox{Multiline=true,MaxLength=4000,Dock=DockStyle.Fill,ScrollBars=ScrollBars.Vertical};
        readonly Button save=new Button{Text="Revisar arquivo",AutoSize=true,Enabled=false};
        readonly Label status=new Label{Dock=DockStyle.Fill};
        readonly List<string> ids=new List<string>();
        string root;
        bool busy;
        public ProjectNotesDialog(Dictionary<string,string> options,string source){
            opts=options;data=source;Text="Memória do projeto · Git";Width=760;Height=620;MinimumSize=new Size(590,560);
            StartPosition=FormStartPosition.CenterParent;Font=new Font("Segoe UI",10);
            var panel=new TableLayoutPanel{RowCount=8,ColumnCount=1,Padding=new Padding(16),Dock=DockStyle.Fill};
            foreach(int h in new int[]{80,42,42,42,36,0,45,78})panel.RowStyles.Add(h==0?new RowStyle(SizeType.Percent,100):new RowStyle(SizeType.Absolute,h));
            panel.Controls.Add(new Label{Dock=DockStyle.Fill,Text="Por padrão, o objetivo e a data vão para a pasta do projeto. Inclua os arquivos no commit normal. Escolha a pasta para mudar a preferência ou acrescentar uma nota. Evite dados privados no objetivo."});
            panel.Controls.Add(pick);panel.Controls.Add(automatic);panel.Controls.Add(missions);
            panel.Controls.Add(new Label{AutoSize=true,Text="Nota opcional para a equipe"});
            panel.Controls.Add(note);panel.Controls.Add(save);panel.Controls.Add(status);Controls.Add(panel);
            pick.Click+=async(s,e)=>{using(var dialog=new FolderBrowserDialog()){if(dialog.ShowDialog(this)!=DialogResult.OK)return;root=dialog.SelectedPath;}await Perform(true);};
            missions.SelectedIndexChanged+=(s,e)=>{save.Enabled=!busy&&missions.SelectedIndex>=0;note.Clear();};
            save.Click+=async(s,e)=>await Perform(false);
            automatic.Click+=async(s,e)=>{
                if(busy)return;
                busy=true;pick.Enabled=automatic.Enabled=save.Enabled=missions.Enabled=note.Enabled=false;
                try{
                    var response=await Request("project-auto","confirmed");
                    automatic.Checked=Convert.ToBoolean(response["autoArchive"]);
                    status.Text="Preferência salva. Inclua sincronizacao.json no commit para aplicar nos outros PCs.";
                }catch{automatic.Checked=!automatic.Checked;status.Text="Não foi possível salvar a preferência. Confira a pasta do projeto.";}
                finally{busy=false;pick.Enabled=automatic.Enabled=missions.Enabled=note.Enabled=true;save.Enabled=missions.SelectedIndex>=0;}
            };
            FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        }
        async Task<Dictionary<string,object>> Request(string action,string hash){
            var input=new Dictionary<string,object>{{"action",action},{"root",root},{"data",data},{"autoArchive",automatic.Checked},{"note",note.Text},{"missionId",missions.SelectedIndex<0?"":ids[missions.SelectedIndex]},{"expectedHash",hash},{"confirm",hash!=null}};
            var r=await Task.Run(()=>Program.RunNativeTransfer(opts,input));
            if(r.ExitCode!=0)throw new Exception(r.Stderr);
            return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(r.Stdout);
        }
        async Task Perform(bool list){
            if(busy)return;
            busy=true;pick.Enabled=missions.Enabled=note.Enabled=save.Enabled=false;
            try{
                if(list){
                    automatic.Enabled=false;missions.Items.Clear();ids.Clear();note.Clear();
                    var r=await Request("project-list",null);automatic.Checked=Convert.ToBoolean(r["autoArchive"]);automatic.Enabled=true;
                    foreach(Dictionary<string,object> item in (System.Collections.IEnumerable)r["items"]){
                        ids.Add(Convert.ToString(item["id"]));missions.Items.Add(item["title"]);
                    }
                    status.Text=ids.Count==0?"Nenhuma missão homologada e arquivada neste projeto.":root;
                }else{
                    var r=await Request("project-preview",null);
                    if(MessageBox.Show(this,root+"\\\\ "+r["relativePath"]+"\\r\\n\\r\\n"+r["content"]+"\\r\\nCriar este arquivo para incluir no próximo commit?","Revisar conteúdo compartilhado",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
                    var result=await Request("project-write",Convert.ToString(r["previewHash"]));
                    status.Text="Arquivo pronto. Inclua no commit e no push do projeto: "+result["relativePath"];
                }
            }catch(Exception ex){
                try{status.Text=Convert.ToString(new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(ex.Message)["message"]);}
                catch{status.Text="Confira o projeto e a instalação do MagicArchive.";}
            }finally{busy=false;pick.Enabled=missions.Enabled=note.Enabled=true;save.Enabled=missions.SelectedIndex>=0;}
        }
    }

    public sealed class LibraryTransferForm : Form
    {
        private readonly Dictionary<string,string> opts;
        private readonly TextBox data,bundle,log;
        private readonly DataGridView roots;
        private readonly Button export,preview,import,chooseRoot,stop,recoverPreview,recover,reconcile;
        private readonly Label status;
        private readonly TableLayoutPanel layout;
        private string previewHash,recoveryHash;
        private bool busy,filling;
        public string ImportedPath {get;private set;}
        private readonly Button pull=new Button{Text="Puxar biblioteca",AutoSize=true};
        private readonly Button publish=new Button{Text="Salvar cópia",AutoSize=true};
        private readonly Button folder=new Button{Text="Pasta de sincronização",AutoSize=true};
        private readonly string preference=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MagicArchive","sync-folder.txt");
        private string syncRoot,sourceData,technicalReceipt;
        private readonly Button detailsButton=new Button{Text="Detalhes técnicos",AutoSize=true};
        private bool PickSyncFolder(){
            using(var pick=new FolderBrowserDialog{Description="Escolha uma pasta privada já sincronizada nos dois computadores. As cópias contêm dados do projeto."}){
                if(pick.ShowDialog(this)!=DialogResult.OK)return false;
                syncRoot=pick.SelectedPath;
                Directory.CreateDirectory(Path.GetDirectoryName(preference));
                File.WriteAllText(preference,syncRoot);
                folder.Text="Trocar pasta";
                return true;
            }
        }
        internal static string LatestCopy(string root){
            string best=null;
            foreach(string path in Directory.EnumerateDirectories(root,"MA-*")){
                if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)continue;
                string name=Path.GetFileName(path);
                if(!System.Text.RegularExpressions.Regex.IsMatch(name,@"^MA-[0-9]{17}-[0-9a-f]{8}$"))continue;
                if(!File.Exists(Path.Combine(path,"bundle-manifest.json"))||!File.Exists(Path.Combine(path,"library-manifest.json")))continue;
                if(best==null||String.CompareOrdinal(path,best)>0)best=path;
            }
            return best;
        }
        private async Task Sync(bool upload){
            if(busy)return;
            try{
                if((String.IsNullOrEmpty(syncRoot)||!Directory.Exists(syncRoot))&&!PickSyncFolder())return;
                string tag=DateTime.UtcNow.ToString("yyyyMMddHHmmssfff",System.Globalization.CultureInfo.InvariantCulture)+"-"+Guid.NewGuid().ToString("N").Substring(0,8);
                string source=Path.GetFullPath(sourceData).TrimEnd('\\')+"\\";
                if((Path.GetFullPath(syncRoot).TrimEnd('\\')+"\\").StartsWith(source,StringComparison.OrdinalIgnoreCase)){
                    status.Text="Escolha uma pasta de sincronização fora da biblioteca local.";return;
                }
                if(upload){
                    data.Text=sourceData;
                    bundle.Text=Path.Combine(syncRoot,"MA-"+tag);
                    await Execute("export");
                    return;
                }
                busy=true;UpdateButtons();status.Text="Procurando a cópia mais recente…";
                string latest;
                try{latest=await Task.Run(()=>LatestCopy(syncRoot));}finally{busy=false;UpdateButtons();}
                if(latest==null){status.Text="Nenhuma cópia completa encontrada. Salve uma cópia no outro computador e aguarde a sincronização.";return;}
                bundle.Text=latest;roots.Rows.Clear();
                data.Text=Path.Combine(Directory.GetParent(Path.GetFullPath(sourceData)).FullName,"MA-local-"+tag);
                await Execute("preview");
                if(previewHash==null&&roots.Rows.Count>0&&ReadRoots().Count==roots.Rows.Count)await Execute("preview");
            }catch(Exception ex){status.Text="Não foi possível sincronizar. "+ex.Message;busy=false;UpdateButtons();}
        }
        private string KnownRoot(string id){
            if(!System.Text.RegularExpressions.Regex.IsMatch(id,@"^project-[a-f0-9]{16}$"))return "";
            try{
                string file=Path.Combine(sourceData,"projects",id+".json");
                if(!File.Exists(file)||new FileInfo(file).Length>65536)return "";
                var cfg=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
                string path=Convert.ToString(cfg["root"]);
                return Convert.ToString(cfg["projectId"])==id&&Directory.Exists(path)?path:"";
            }catch{return "";}
        }
        public LibraryTransferForm(Dictionary<string,string> options)
        {
            opts=new Dictionary<string,string>(options);
            Text="MagicArchive · Sincronizar biblioteca"; Width=940; Height=790; MinimumSize=new Size(720,600); StartPosition=FormStartPosition.CenterScreen;
            layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=7,Padding=new Padding(12)};
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,74));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,40));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,40));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent,40));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,78));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,30));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent,60));
            Controls.Add(layout);
            var quick=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoScroll=true};
            var git=new Button{Text="Memória automática no Git",AutoSize=true};
            git.Click+=(s,e)=>{if(!busy)using(var dlg=new ProjectNotesDialog(opts,sourceData))dlg.ShowDialog(this);};
            quick.Controls.AddRange(new Control[]{git,pull,publish,folder,detailsButton,new Label{AutoSize=true,Text="Use a mesma pasta privada nos dois PCs. Feche o Core antes de transferir. A cópia local é preservada."}});
            layout.Controls.Add(quick,0,0);
            data=new TextBox{Dock=DockStyle.Fill,Text=opts.ContainsKey("data")?opts["data"]:Program.DefaultDataDir()};
            bundle=new TextBox{Dock=DockStyle.Fill};
            sourceData=data.Text;
            try{if(File.Exists(preference)){syncRoot=File.ReadAllText(preference);folder.Text="Trocar pasta";}}catch{}
            detailsButton.Click+=(s,e)=>{if(!busy&&!String.IsNullOrEmpty(technicalReceipt))log.Text=technicalReceipt;};
            pull.Click+=async(s,e)=>await Sync(false);
            publish.Click+=async(s,e)=>await Sync(true);
            folder.Click+=(s,e)=>{try{if(PickSyncFolder())status.Text="Pasta selecionada: "+syncRoot;}catch(Exception ex){status.Text=ex.Message;}};
            Shown+=(s,e)=>{if(!String.IsNullOrEmpty(syncRoot))status.Text="Pasta de sincronização: "+syncRoot;};
            layout.Controls.Add(PathRow("Dados",data),0,1);layout.Controls.Add(PathRow("Pacote",bundle),0,2);
            roots=new DataGridView{Dock=DockStyle.Fill,AllowUserToAddRows=false,AllowUserToDeleteRows=false,AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill,RowHeadersVisible=false,SelectionMode=DataGridViewSelectionMode.CellSelect};
            roots.Columns.Add(new DataGridViewTextBoxColumn{Name="project",HeaderText="Projeto",ReadOnly=true,FillWeight=35});
            roots.Columns.Add(new DataGridViewTextBoxColumn{Name="root",HeaderText="Pasta do clone (mapeie cada projeto)",FillWeight=65});
            layout.Controls.Add(roots,0,3);
            var actions=new FlowLayoutPanel{Dock=DockStyle.Fill};
            chooseRoot=new Button{Text="Escolher pasta do clone",AutoSize=true};
            export=new Button{Text="Exportar",AutoSize=true};
            preview=new Button{Text="Prévia de importação",AutoSize=true};
            import=new Button{Text="Importar prévia confirmada",AutoSize=true,Enabled=false};
            stop=new Button{Text="Parar Core ocioso",AutoSize=true};
            recoverPreview=new Button{Text="Prévia de recuperação",AutoSize=true};
            recover=new Button{Text="Recuperar prévia",AutoSize=true,Enabled=false};
            reconcile=new Button{Text="Reconciliar arquivos dos clones",AutoSize=true};
            actions.Controls.AddRange(new Control[]{chooseRoot,export,preview,import,stop,recoverPreview,recover,reconcile});layout.Controls.Add(actions,0,4);
            status=new Label{Dock=DockStyle.Fill,Text="Nenhuma operação executada."};layout.Controls.Add(status,0,5);
            log=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Both,WordWrap=false};layout.Controls.Add(log,0,6);
            data.TextChanged+=(s,e)=>InvalidatePreview();bundle.TextChanged+=(s,e)=>{if(!busy){filling=true;roots.Rows.Clear();filling=false;}InvalidatePreview();};
            roots.CellValueChanged+=(s,e)=>InvalidatePreview();roots.CurrentCellDirtyStateChanged+=(s,e)=>{if(roots.IsCurrentCellDirty)roots.CommitEdit(DataGridViewDataErrorContexts.Commit);};
            chooseRoot.Click+=(s,e)=>{if(roots.CurrentRow==null)return;using(var pick=new FolderBrowserDialog()){pick.Description="Selecione o clone correspondente ao projeto";if(pick.ShowDialog(this)==DialogResult.OK)roots.CurrentRow.Cells["root"].Value=pick.SelectedPath;}};
            stop.Click+=async(s,e)=>await StopCore();
            export.Click+=async(s,e)=>await Execute("export");
            preview.Click+=async(s,e)=>await Execute("preview");
            import.Click+=async(s,e)=>await Execute("import");
            recoverPreview.Click+=async(s,e)=>await Execute("recover-preview");
            recover.Click+=async(s,e)=>await Execute("recover");
            reconcile.Click+=(s,e)=>{if(busy)return;using(var review=new ReconciliationForm(opts,data.Text.Trim(),bundle.Text.Trim()))review.ShowDialog(this);};
            FormClosing+=(s,e)=>{if(busy){e.Cancel=true;status.Text="Operação ativa; não interrompa a escrita.";}};
            UpdateButtons();
        }
        private Control PathRow(string label,TextBox field){
            var row=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=3};
            row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,76));row.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,100));
            row.Controls.Add(new Label{Text=label,Anchor=AnchorStyles.Left,AutoSize=true},0,0);row.Controls.Add(field,1,0);
            var pick=new Button{Text="Selecionar…",Dock=DockStyle.Fill};row.Controls.Add(pick,2,0);
            pick.Click+=(s,e)=>{if(busy)return;using(var dialog=new FolderBrowserDialog()){if(Directory.Exists(field.Text))dialog.SelectedPath=field.Text;if(dialog.ShowDialog(this)==DialogResult.OK)field.Text=dialog.SelectedPath;}};
            return row;
        }
        private void InvalidatePreview(){if(filling)return;previewHash=recoveryHash=null;UpdateButtons();}
        private void UpdateButtons(){pull.Enabled=folder.Enabled=publish.Enabled=data.Enabled=bundle.Enabled=roots.Enabled=chooseRoot.Enabled=export.Enabled=preview.Enabled=stop.Enabled=recoverPreview.Enabled=reconcile.Enabled=!busy;import.Enabled=!busy&&previewHash!=null;recover.Enabled=!busy&&recoveryHash!=null;}
        private async Task StopCore(){
            if(busy||MessageBox.Show("Feche o Antigravity para evitar reinício. Parar o Core ocioso dos dados selecionados?","Confirmação local",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
            var selected=new Dictionary<string,string>(opts);selected["data"]=data.Text.Trim();
            busy=true;InvalidatePreview();UpdateButtons();status.Text="Solicitando parada cooperativa...";
            try{var result=await Task.Run(()=>Program.RunMaintenance(selected,"stop"));log.Text=result.ExitCode==0?result.Stdout:result.Stderr;status.Text=result.ExitCode==0?"Core parado no momento da verificação; a transferência verifica os locks novamente.":"Parada recusada; não transfira até resolver o bloqueio.";}catch(Exception ex){status.Text=ex.Message;}finally{busy=false;UpdateButtons();}
        }
        private Dictionary<string,string> ReadRoots(){
            roots.EndEdit();var map=new Dictionary<string,string>();
            foreach(DataGridViewRow row in roots.Rows){string id=Convert.ToString(row.Cells["project"].Value),path=Convert.ToString(row.Cells["root"].Value).Trim();if(path.Length>0)map.Add(id,path);}
            return map;
        }
        private void FillRoots(Dictionary<string,object> receipt,Dictionary<string,string> prior){
            object value;if(!receipt.TryGetValue("projectBindings",out value))return;
            var items=value as System.Collections.IEnumerable;if(items==null)return;
            filling=true;
            try{roots.Rows.Clear();foreach(object item in items){var binding=item as Dictionary<string,object>;if(binding==null||!binding.ContainsKey("projectId"))continue;string id=Convert.ToString(binding["projectId"]),path;prior.TryGetValue(id,out path);roots.Rows.Add(id,path??KnownRoot(id));}}
            finally{filling=false;}
        }
        private async Task Execute(string action){
            if(busy)return;
            Dictionary<string,string> map;try{map=ReadRoots();}catch(Exception ex){status.Text=ex.Message;return;}
            bool mutates=action=="export"||action=="import"||action=="recover";
            if(action=="import"&&previewHash==null||action=="recover"&&recoveryHash==null){status.Text="Gere a prévia exata antes de confirmar.";return;}
            if(mutates&&MessageBox.Show("Confirmar "+(action=="export"?"exportação":action=="recover"?"recuperação da prévia exata, incluindo arquivamento de locks comprovadamente órfãos e preservação privada dos bytes interrompidos":"importação da prévia exata")+"?\r\nDados: "+data.Text+"\r\nPacote: "+bundle.Text,"Confirmação local",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return;
            var request=new Dictionary<string,object>{{"action",action},{"data",data.Text.Trim()},{"bundle",bundle.Text.Trim()},{"roots",action=="export"||action.StartsWith("recover")?new Dictionary<string,string>():map},{"confirm",mutates}};
            if(action=="import")request["previewHash"]=previewHash;
            if(action=="recover")request["previewHash"]=recoveryHash;
            previewHash=recoveryHash=null;busy=true;UpdateButtons();status.Text="Executando "+action+"; mantenha a janela aberta.";
            try{
                var result=await Task.Run(()=>Program.RunNativeTransfer(opts,request));
                technicalReceipt=result.ExitCode==0?result.Stdout:result.Stderr;
                log.Text=technicalReceipt;
                if(result.ExitCode!=0){status.Text="Operação recusada ou interrompida. Consulte os detalhes antes de repetir.";return;}
                var serializer=new JavaScriptSerializer{MaxJsonLength=16*1024*1024};
                var receipt=serializer.Deserialize<Dictionary<string,object>>(result.Stdout);
                if(action=="preview"){FillRoots(receipt,map);object ready,hash;if(receipt.TryGetValue("ready",out ready)&&ready is bool&&(bool)ready&&receipt.TryGetValue("previewHash",out hash))previewHash=Convert.ToString(hash);status.Text=previewHash==null?"Confira as pastas dos projetos e gere outra prévia.":"Prévia válida. Confira as pastas antes de importar.";if(previewHash!=null)log.Text="Projetos na cópia: "+roots.Rows.Count+"\r\nOrigem: "+bundle.Text+"\r\nNova biblioteca: "+data.Text+"\r\n\r\nA biblioteca atual e os arquivos dos projetos serão preservados. As alterações locais não serão mescladas.";}
                else if(action=="recover-preview"){object ready,hash;if(receipt.TryGetValue("canRecover",out ready)&&ready is bool&&(bool)ready&&receipt.TryGetValue("previewHash",out hash))recoveryHash=Convert.ToString(hash);status.Text=recoveryHash==null?"Sem recuperação elegível; consulte o journal e os locks.":"Prévia de recuperação válida; revise os locks e os arquivos antes de confirmar.";}
                else if(action=="import"){
                    ImportedPath=data.Text.Trim();log.Text="Biblioteca recebida em "+ImportedPath;
                    status.Text="Cópia importada em pasta separada. A biblioteca original permanece intacta.";
                    if(MessageBox.Show(this,"Usar a biblioteca recebida na próxima instalação ou atualização desta janela? Confira os projetos antes de continuar. A biblioteca anterior permanece em disco.","Biblioteca recebida",MessageBoxButtons.YesNo,MessageBoxIcon.Question)==DialogResult.Yes)DialogResult=DialogResult.OK;
                }
                else{log.Text="Cópia salva em "+bundle.Text;status.Text="Cópia salva. Aguarde a pasta terminar de sincronizar antes de puxar no outro computador.";}
            }catch(Exception ex){status.Text="Resultado não confirmado. "+ex.Message;}
            finally{busy=false;UpdateButtons();}
        }
    }
    public sealed class ReconciliationForm : Form
    {
        private readonly Dictionary<string,string> opts;
        private readonly string dataDir,bundleDir;
        private readonly DataGridView files;
        private readonly TextBox destination,log;
        private readonly Button refresh,stage,browse;
        private readonly Label status;
        private string previewHash;
        private bool busy,filling;
        public ReconciliationForm(Dictionary<string,string> options,string data,string bundle)
        {
            opts=new Dictionary<string,string>(options);dataDir=data;bundleDir=bundle;
            Text="MagicArchive · Reconciliação dos clones";Width=980;Height=710;MinimumSize=new Size(800,600);StartPosition=FormStartPosition.CenterParent;
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=6,Padding=new Padding(12)};
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute,100));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,38));layout.RowStyles.Add(new RowStyle(SizeType.Percent,65));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,44));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,32));layout.RowStyles.Add(new RowStyle(SizeType.Percent,35));
            Controls.Add(layout);
            layout.Controls.Add(new Label{Dock=DockStyle.Fill,Text="Compare o pacote exato do último import com os clones vinculados. Selecione arquivos ausentes ou diferentes; a revisão copia as duas versões para uma pasta nova, sem escrever nos clones. Use Git para revisar/mesclar manualmente.\r\nDados: "+dataDir+"\r\nPacote: "+bundleDir},0,0);
            var pathRow=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=3};pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,120));pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,110));
            destination=new TextBox{Dock=DockStyle.Fill};browse=new Button{Text="Selecionar…",Dock=DockStyle.Fill};
            pathRow.Controls.Add(new Label{Text="Pasta de revisão",AutoSize=true},0,0);pathRow.Controls.Add(destination,1,0);pathRow.Controls.Add(browse,2,0);layout.Controls.Add(pathRow,0,1);
            files=new DataGridView{Dock=DockStyle.Fill,AllowUserToAddRows=false,AllowUserToDeleteRows=false,RowHeadersVisible=false,AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill};
            files.Columns.Add(new DataGridViewCheckBoxColumn{Name="select",HeaderText="Revisar",FillWeight=10});
            files.Columns.Add(new DataGridViewTextBoxColumn{Name="path",HeaderText="Arquivo",ReadOnly=true,FillWeight=55});
            files.Columns.Add(new DataGridViewTextBoxColumn{Name="state",HeaderText="Estado",ReadOnly=true,FillWeight=20});
            files.Columns.Add(new DataGridViewTextBoxColumn{Name="project",HeaderText="Projeto",ReadOnly=true,FillWeight=25});
            layout.Controls.Add(files,0,2);
            var actions=new FlowLayoutPanel{Dock=DockStyle.Fill};
            refresh=new Button{Text="Comparar arquivos",AutoSize=true};stage=new Button{Text="Preparar revisão selecionada",AutoSize=true,Enabled=false};
            actions.Controls.AddRange(new Control[]{refresh,stage});layout.Controls.Add(actions,0,3);
            status=new Label{Dock=DockStyle.Fill,Text="Nenhuma comparação executada."};layout.Controls.Add(status,0,4);
            log=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Both,WordWrap=false};layout.Controls.Add(log,0,5);
            browse.Click+=(s,e)=>{using(var pick=new FolderBrowserDialog()){if(pick.ShowDialog(this)==DialogResult.OK)destination.Text=pick.SelectedPath;}};
            destination.TextChanged+=(s,e)=>UpdateButtons();
            files.CurrentCellDirtyStateChanged+=(s,e)=>{if(files.IsCurrentCellDirty)files.CommitEdit(DataGridViewDataErrorContexts.Commit);};
            files.CellValueChanged+=(s,e)=>{if(!filling)UpdateButtons();};
            refresh.Click+=async(s,e)=>await Execute("reconcile-preview");
            stage.Click+=async(s,e)=>await Execute("reconcile-stage");
            FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};UpdateButtons();
        }
        private List<string> Selection(){
            var selected=new List<string>();
            foreach(DataGridViewRow row in files.Rows)if(row.Tag is string&&row.Cells["select"].Value is bool&&(bool)row.Cells["select"].Value)selected.Add((string)row.Tag);
            return selected;
        }
        private void UpdateButtons(){refresh.Enabled=browse.Enabled=destination.Enabled=files.Enabled=!busy;int count=Selection().Count;stage.Enabled=!busy&&previewHash!=null&&count>0&&count<=200&&!string.IsNullOrWhiteSpace(destination.Text);}
        private async Task Execute(string action){
            if(busy)return;files.EndEdit();var selection=Selection();
            var request=new Dictionary<string,object>{{"action",action},{"data",dataDir},{"bundle",bundleDir},{"roots",new Dictionary<string,string>()},{"confirm",action=="reconcile-stage"}};
            if(action=="reconcile-stage"){
                if(previewHash==null||selection.Count<1||selection.Count>200)return;
                if(MessageBox.Show("Preparar "+selection.Count+" arquivos na pasta nova indicada? Nenhum clone será alterado.","Confirmação local",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
                request["previewHash"]=previewHash;request["selection"]=selection;request["reviewDir"]=destination.Text.Trim();
            }
            previewHash=null;busy=true;UpdateButtons();status.Text="Consultando o inventário real...";
            try{
                var result=await Task.Run(()=>Program.RunNativeTransfer(opts,request));log.Text=result.ExitCode==0?result.Stdout:result.Stderr;
                if(result.ExitCode!=0){status.Text="Recusado; verifique o erro e gere nova prévia.";return;}
                var receipt=new JavaScriptSerializer{MaxJsonLength=32*1024*1024}.Deserialize<Dictionary<string,object>>(result.Stdout);
                if(action=="reconcile-preview"){
                    filling=true;
                    try{
                        files.Rows.Clear();
                        foreach(object item in (System.Collections.IEnumerable)receipt["files"]){
                            var f=(Dictionary<string,object>)item;string state=Convert.ToString(f["status"]);int index=files.Rows.Add(false,Convert.ToString(f["path"]),state,Convert.ToString(f["projectId"]));
                            if(state=="missing"||state=="different")files.Rows[index].Tag=Convert.ToString(f["id"]);else files.Rows[index].Cells["select"].ReadOnly=true;
                        }
                    }finally{filling=false;}
                    previewHash=Convert.ToString(receipt["previewHash"]);status.Text="Comparação pronta. Selecione até 200 arquivos ausentes/diferentes por revisão.";
                }else status.Text="Recibo gravado na pasta de revisão. Os clones não foram modificados.";
            }catch(Exception ex){status.Text="Resultado não confirmado: "+ex.Message;}
            finally{busy=false;UpdateButtons();}
        }
    }

    public sealed class UpdateMaintenanceForm : Form
    {
        private readonly Dictionary<string,string> opts;
        private readonly TextBox log;
        private readonly ComboBox channel;
        private readonly Button apply, check, status;
        private string checkedTag, checkedChannel;
        private bool busy;
        public UpdateMaintenanceForm(Dictionary<string,string> options)
        {
            opts=new Dictionary<string,string>(options);
            Text="MagicArchive · Edições"; Width=680; Height=520; StartPosition=FormStartPosition.CenterParent;
            var bar=new FlowLayoutPanel { Dock=DockStyle.Top, Height=70, AutoSize=false };
            channel=new ComboBox { DropDownStyle=ComboBoxStyle.DropDownList, Width=120 };
            channel.Items.AddRange(new object[]{"stable","experimental"}); channel.SelectedIndex=0;
            check=new Button {Text="Consultar edições", AutoSize=true};
            apply=new Button {Text="Instalar edição consultada", AutoSize=true,Enabled=false};
            status=new Button {Text="Consultar recibo",AutoSize=true};
            bar.Controls.AddRange(new Control[]{channel,check,apply,status});
            log=new TextBox {Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Both,WordWrap=false};
            Controls.Add(log); Controls.Add(bar);
            channel.SelectedIndexChanged+=(s,e)=>{checkedTag=null;UpdateButtons();};
            check.Click+=async(s,e)=>await Execute("check");
            status.Click+=async(s,e)=>await Execute("status");
            apply.Click+=async(s,e)=>{
                if(checkedTag==null||MessageBox.Show("Solicitar instalação da edição "+checkedTag+"? O Core verificará a versão e os trabalhos ativos novamente.","Confirmação",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
                await Execute("apply");
            };
            Shown+=async(s,e)=>await Execute("status");
            FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        }
        private void UpdateButtons(){check.Enabled=status.Enabled=channel.Enabled=!busy;apply.Enabled=!busy&&checkedTag!=null;}
        private async Task Execute(string action){
            if(busy)return;busy=true;UpdateButtons();
            var selected=Convert.ToString(channel.SelectedItem);var tag=checkedTag;
            if(action!="status")checkedTag=null;
            try{
                var result=await Task.Run(()=>Program.RunMaintenance(opts,action,action=="apply"?checkedChannel:selected,action=="apply"?tag:null));
                log.Text=result.ExitCode==0?result.Stdout:result.Stderr;
                if(action=="check"&&result.ExitCode==0){
                    var response=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(result.Stdout);
                    object release;
                    if(response.TryGetValue("available",out release)&&release is Dictionary<string,object>){
                        var row=(Dictionary<string,object>)release;object value;
                        if(row.TryGetValue("tag",out value)){checkedTag=Convert.ToString(value);checkedChannel=selected;}
                    }
                }
                if(action=="apply"&&result.ExitCode==0)log.AppendText("\r\nSolicitação registrada; consulte o recibo até uma fase terminal. Não presuma instalação concluída.");
            }catch(Exception ex){log.Text=ex.Message;checkedTag=null;}
            finally{busy=false;UpdateButtons();}
        }
    }

    public class SetupMainForm : Form
    {
        private readonly Dictionary<string, string> _opts;
        private readonly TextBox _log;
        private bool _themeEnabled = false;

        public SetupMainForm(Dictionary<string, string> opts)
        {
            _opts = opts ?? new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            Text = "MagicArchive · Central de manutenção";
            Width = 580;
            Height = 670;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 22, 34);
            ForeColor = Color.FromArgb(236, 226, 198);

            var title = new Label
            {
                Text = "MagicArchive · Instalação e manutenção",
                Font = new Font("Segoe UI", 14, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(24, 20)
            };
            var desc = new Label
            {
                Text = "Instalador autocontido: verifica runtime, plugin Antigravity, MCP global, Core e atalhos com rollback.",
                Location = new Point(24, 56),
                Width = 520,
                Height = 36
            };

            var btnInstall = new Button { Text = "Instalar / Atualizar Runtime", Location = new Point(24, 102), Width = 248, Height = 38 };
            var btnRepair = new Button { Text = "Reparar Locks / Integridade", Location = new Point(292, 102), Width = 248, Height = 38 };
            var btnTheme = new Button { Text = "Alternar Tema Arcano (IDE)", Location = new Point(24, 150), Width = 248, Height = 38 };
            var btnUninstall = new Button { Text = "Desinstalar (Preserva Acervo)", Location = new Point(292, 150), Width = 248, Height = 38 };
            var btnRecover = new Button { Text = "Recuperar registro do plugin", Location = new Point(24, 198), Width = 516, Height = 36 };

            var btnUpdates = new Button { Text = "Edições e estado da atualização", Location = new Point(24, 242), Width = 516, Height = 36 };
            var btnStop = new Button { Text = "Parar Core com segurança", Location = new Point(24, 286), Width = 248, Height = 36 };
            var btnTransfer = new Button { Text = "Sincronizar biblioteca", Location = new Point(292, 286), Width = 248, Height = 36 };
            var btnAdvanced = new Button { Text = "Operações avançadas do criador", Location = new Point(24, 326), Width = 516, Height = 36 };
            _log = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Location = new Point(24, 372),
                Width = 516,
                Height = 216,
                BackColor = Color.FromArgb(14, 15, 24),
                ForeColor = Color.FromArgb(215, 220, 232),
                Font = new Font("Consolas", 9),
                Text = Program.BuildPreflightReport(_opts)
            };

            btnInstall.Click += async (s, e) =>
            {
                if (MessageBox.Show("Instalar a edição deste Setup verificado no runtime indicado? Encerre trabalhos ativos antes de continuar.", "Confirmar instalação", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
                await RunActionAsync("Instalação / Atualização", () => Program.RunInstallOrUpdate(new Dictionary<string, string>(_opts)));
            };
            btnRepair.Click += async (s, e) =>
            {
                if (MessageBox.Show("Executar reparo local de locks comprovadamente órfãos e integridade? Nenhum processo ativo será encerrado à força.", "Confirmar reparo", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
                await RunActionAsync("Reparo Seguro", () => Program.RunRepair(new Dictionary<string, string>(_opts)));
            };
            btnRecover.Click += async (s, e) =>
            {
                var confirm = MessageBox.Show(
                    "Esta recuperação arquiva recibos de instalação ambíguos, remove registro prévio conflitante do plugin 'magicarchive' no CLI do Antigravity e reinstala a edição contida no pacote verificado.\r\n\r\nO procedimento não solicita exclusão do acervo; mantenha uma cópia de segurança.\r\n\r\nDeseja continuar?",
                    "MagicArchive · Recuperação / Migração Segura",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question);
                if (confirm != DialogResult.Yes) return;
                var next = new Dictionary<string, string>(_opts);
                next["recover-companion"] = "";
                await RunActionAsync("Recuperação / Migração do Plugin", () => Program.RunInstallOrUpdate(next));
            };
            btnTheme.Click += async (s, e) =>
            {
                var next = new Dictionary<string, string>(_opts);
                if (_themeEnabled) next["disable"] = "";
                else next.Remove("disable");
                var res = await Task.Run(() => Program.RunThemeToggle(next));
                if (res.ExitCode == 0) _themeEnabled = !_themeEnabled;
                ReportAction("Tema Arcano", res);
            };
            btnUninstall.Click += async (s, e) =>
            {
                if (MessageBox.Show("Remover o runtime instalado? O acervo não é alvo desta operação.", "Confirmar desinstalação", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
                await RunActionAsync("Desinstalação", () => Program.RunUninstall(new Dictionary<string, string>(_opts)));
            };

            btnStop.Click += async (s,e) => {
                if (MessageBox.Show("Parar o Core verificado sem perder trabalho pendente? Execuções ativas ou efeitos incertos continuam bloqueados.", "Confirmação local", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
                await RunActionAsync("Parada cooperativa", () => Program.RunMaintenance(_opts,"stop"));
            };
            btnUpdates.Click += (s,e) => { using(var editions = new UpdateMaintenanceForm(_opts)) editions.ShowDialog(this); };
            btnTransfer.Click += (s,e)=>{using(var transfer=new LibraryTransferForm(_opts)){if(transfer.ShowDialog(this)==DialogResult.OK&&transfer.ImportedPath!=null)_opts["data"]=transfer.ImportedPath;}};
            btnAdvanced.Click+=(s,e)=>{using(var advanced=new AdvancedLocalForm(_opts))advanced.ShowDialog(this);};
            title.ForeColor = Color.FromArgb(250,235,196);
            desc.ForeColor = Color.FromArgb(218,225,240);
            foreach (var btn in new Button[]{btnInstall,btnRepair,btnTheme,btnUninstall,btnRecover,btnUpdates,btnStop,btnTransfer,btnAdvanced}) {
                btn.UseVisualStyleBackColor=false; btn.FlatStyle=FlatStyle.Flat;
                btn.BackColor=Color.FromArgb(44,50,68); btn.ForeColor=Color.FromArgb(245,240,224);
                btn.FlatAppearance.BorderColor=Color.FromArgb(142,151,172);
                btn.FlatAppearance.MouseOverBackColor=Color.FromArgb(60,68,90);
                btn.FlatAppearance.MouseDownBackColor=Color.FromArgb(72,80,104);
            }
            btnInstall.BackColor=Color.FromArgb(64,89,76);
            Controls.AddRange(new Control[] { title, desc, btnInstall, btnRepair, btnTheme, btnUninstall, btnRecover, btnUpdates, btnStop, btnTransfer, btnAdvanced, _log });
        }

        private async Task RunActionAsync(string label, Func<ProcessResult> work)
        {
            Enabled = false;
            _log.Text = label + ": executando verificações...";
            try
            {
                var res = await Task.Run(work);
                ReportAction(label, res);
            }
            catch (Exception ex) { _log.Text = label + ": falha; consulte o estado antes de repetir. " + ex.Message; }
            finally
            {
                Enabled = true;
            }
        }

        private void ReportAction(string label, ProcessResult res)
        {
            string outText = string.IsNullOrEmpty(res.Stdout) ? res.Stderr : res.Stdout;
            _log.Text = outText;
            if (res.ExitCode == 0)
            {
                MessageBox.Show(label + " concluída e verificada com sucesso.\r\nObservação: a descoberta efetiva do plugin no App Antigravity deve ser confirmada ao abrir o aplicativo.\r\nConfira os detalhes no painel.", "MagicArchive", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            else if (res.ExitCode == 10 || (outText ?? "").IndexOf("\"installStatus\": \"partial\"", StringComparison.OrdinalIgnoreCase) >= 0 || (outText ?? "").IndexOf("host_cli_not_found", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                string partialHint = (outText ?? "").IndexOf("host_cli_not_found", StringComparison.OrdinalIgnoreCase) >= 0
                    ? "\r\n\r\nInstalação PARCIAL: a CLI oficial do Antigravity (agy) não foi encontrada. O runtime e o MCP foram preservados/configurados, mas o plugin nativo ainda não foi registrado.\r\nDeseja abrir a página oficial de download do Antigravity (https://antigravity.google/download) no navegador agora? Após instalar, clique novamente em 'Instalar / Atualizar Runtime'."
                    : "\r\n\r\nInstalação PARCIAL: revise os itens pendentes no painel antes de considerar a instalação completa.";
                if ((outText ?? "").IndexOf("host_cli_not_found", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    var ans = MessageBox.Show(label + " concluída de forma PARCIAL." + partialHint, "MagicArchive · Instalação Parcial", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                    if (ans == DialogResult.Yes)
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo("https://antigravity.google/download") { UseShellExecute = true });
                        }
                        catch { }
                        return;
                    }
                }
                else
                {
                    MessageBox.Show(label + " concluída de forma PARCIAL (código " + res.ExitCode + ")." + partialHint + "\r\n\r\n" + outText, "MagicArchive · Instalação Parcial", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            else
            {
                string hint = (outText ?? "").IndexOf("ambiguous", StringComparison.OrdinalIgnoreCase) >= 0 || (outText ?? "").IndexOf("COMPANION_", StringComparison.OrdinalIgnoreCase) >= 0
                    ? "\r\n\r\nSugestão acionável: clique em 'Recuperar / Migrar Plugin (V4/V5 → V5.5)' para arquivar o recibo ambíguo e reinstalar o plugin sem apagar seus dados."
                    : "";
                MessageBox.Show(label + " falhou (código " + res.ExitCode + "). Nenhuma operação incompleta foi dada como concluída." + hint + "\r\n\r\n" + outText, "MagicArchive · Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
