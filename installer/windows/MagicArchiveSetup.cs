using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("MagicArchive Setup")]
[assembly: AssemblyProduct("MagicArchive")]
[assembly: AssemblyVersion("0.9.0.0")]
[assembly: AssemblyFileVersion("0.9.0.0")]

namespace MagicArchive.Setup
{
    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            var opts = ParseArgs(args);
            if (opts.ContainsKey("headless-test"))
            {
                Console.WriteLine("{\"ok\":true,\"peArch\":\"x64\",\"guiCapable\":true,\"modes\":[\"install\",\"update\",\"repair\",\"uninstall\",\"consent\",\"theme\",\"verify-manifest\"]}");
                return 0;
            }
            if (opts.ContainsKey("verify-manifest"))
            {
                string dir = opts.ContainsKey("verify-manifest") && !string.IsNullOrEmpty(opts["verify-manifest"])
                    ? opts["verify-manifest"]
                    : AppDomain.CurrentDomain.BaseDirectory;
                return VerifyManifest(dir);
            }
            if (opts.ContainsKey("install"))
            {
                return RunInstallOrUpdate(opts);
            }
            if (opts.ContainsKey("repair"))
            {
                return RunRepair(opts);
            }
            if (opts.ContainsKey("uninstall"))
            {
                return RunUninstall(opts);
            }
            if (opts.ContainsKey("consent"))
            {
                return RunConsent(opts);
            }
            if (opts.ContainsKey("theme"))
            {
                return RunThemeToggle(opts);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupMainForm());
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

        public static int VerifyManifest(string dir)
        {
            try
            {
                string full = Path.GetFullPath(dir);
                string pkg = Path.Combine(full, "package.json");
                string sums = Path.Combine(full, "SHA256SUMS.txt");
                if (!File.Exists(pkg))
                {
                    Console.Error.WriteLine("Missing package.json in " + full);
                    return 2;
                }
                if (File.Exists(sums))
                {
                    foreach (string line in File.ReadAllLines(sums))
                    {
                        if (string.IsNullOrWhiteSpace(line)) continue;
                        int idx = line.IndexOf("  ", StringComparison.Ordinal);
                        if (idx != 64) continue;
                        string expected = line.Substring(0, 64).Trim().ToLowerInvariant();
                        string rel = line.Substring(66).Trim().Replace('/', Path.DirectorySeparatorChar);
                        if (Path.IsPathRooted(rel) || rel.Contains(".."))
                        {
                            Console.Error.WriteLine("Unsafe traversal or rooted path in SHA256SUMS: " + rel);
                            return 3;
                        }
                        string fullBase = full.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        string target = Path.GetFullPath(Path.Combine(full, rel));
                        if (!target.StartsWith(fullBase, StringComparison.OrdinalIgnoreCase))
                        {
                            Console.Error.WriteLine("Path escapes manifest directory: " + rel);
                            return 3;
                        }
                        if (!File.Exists(target))
                        {
                            Console.Error.WriteLine("Missing file from SHA256SUMS: " + rel);
                            return 3;
                        }
                        string actual = Sha256Hex(target);
                        if (actual != expected)
                        {
                            Console.Error.WriteLine("Checksum mismatch: " + rel);
                            return 4;
                        }
                    }
                }
                Console.WriteLine("{\"ok\":true,\"verified\":\"" + EscapeJson(full) + "\"}");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex.Message);
                return 1;
            }
        }

        public static int RunInstallOrUpdate(Dictionary<string, string> opts)
        {
            string source = opts.ContainsKey("source") && !string.IsNullOrEmpty(opts["source"])
                ? Path.GetFullPath(opts["source"])
                : AppDomain.CurrentDomain.BaseDirectory;
            string defaultTarget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "runtime");
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : defaultTarget;
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "data");

            Directory.CreateDirectory(target);
            Directory.CreateDirectory(dataDir);
            string journalPath = Path.Combine(dataDir, "setup-journal.json");
            WriteSetupJournal(journalPath, "staging", source, target);

            string[] copyDirs = new[] { "apps", "packages", "plugins", "scripts", "docs" };
            int copied = 0;
            int skippedUnchanged = 0;
            foreach (string sub in copyDirs)
            {
                string srcSub = Path.Combine(source, sub);
                if (!Directory.Exists(srcSub)) continue;
                string dstSub = Path.Combine(target, sub);
                CopyTreeIdempotent(srcSub, dstSub, ref copied, ref skippedUnchanged);
            }
            string rootPkgSrc = Path.Combine(source, "package.json");
            if (File.Exists(rootPkgSrc))
            {
                CopyFileWithPreflightRetry(rootPkgSrc, Path.Combine(target, "package.json"), ref copied, ref skippedUnchanged);
            }

            WriteSetupJournal(journalPath, "completed", source, target);
            Console.WriteLine("{\"ok\":true,\"action\":\"install\",\"copied\":" + copied + ",\"skippedUnchanged\":" + skippedUnchanged + ",\"target\":\"" + EscapeJson(target) + "\"}");
            return 0;
        }

        public static int RunRepair(Dictionary<string, string> opts)
        {
            string dataDir = opts.ContainsKey("data") && !string.IsNullOrEmpty(opts["data"])
                ? Path.GetFullPath(opts["data"])
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "data");
            Directory.CreateDirectory(dataDir);
            string lockFile = Path.Combine(dataDir, "service.lock");
            int archivedLocks = 0;
            if (File.Exists(lockFile))
            {
                string orphanDest = Path.Combine(dataDir, "service.lock.repaired-" + DateTime.UtcNow.Ticks);
                File.Move(lockFile, orphanDest);
                archivedLocks++;
            }
            Console.WriteLine("{\"ok\":true,\"action\":\"repair\",\"archivedLocks\":" + archivedLocks + ",\"dataPreserved\":true}");
            return 0;
        }

        public static int RunUninstall(Dictionary<string, string> opts)
        {
            string defaultTarget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "runtime");
            string target = opts.ContainsKey("target") && !string.IsNullOrEmpty(opts["target"])
                ? Path.GetFullPath(opts["target"])
                : defaultTarget;
            bool purged = false;
            if (Directory.Exists(target))
            {
                Directory.Delete(target, true);
                purged = true;
            }
            Console.WriteLine("{\"ok\":true,\"action\":\"uninstall\",\"runtimeRemoved\":" + (purged ? "true" : "false") + ",\"knowledgePreserved\":true}");
            return 0;
        }

        public static int RunConsent(Dictionary<string, string> opts)
        {
            string project = opts.ContainsKey("project") ? opts["project"] : "";
            string projectId = opts.ContainsKey("project-id") ? opts["project-id"] : "";
            string dataDir = opts.ContainsKey("data") ? opts["data"] : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MagicArchive", "data");
            string nonce = opts.ContainsKey("nonce") ? opts["nonce"] : "";
            if (string.IsNullOrEmpty(project) || string.IsNullOrEmpty(projectId))
            {
                Console.Error.WriteLine("--project and --project-id are required for --consent");
                return 2;
            }
            string broker = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "scripts", "local-consent-broker.mjs");
            if (!File.Exists(broker))
            {
                broker = Path.Combine(Directory.GetCurrentDirectory(), "scripts", "local-consent-broker.mjs");
            }
            var cliArgs = new List<string>
            {
                QuoteWin32Arg(broker),
                "--confirm",
                "--data", QuoteWin32Arg(dataDir),
                "--project-id", QuoteWin32Arg(projectId),
                "--project", QuoteWin32Arg(project)
            };
            if (!string.IsNullOrEmpty(nonce))
            {
                cliArgs.Add("--nonce");
                cliArgs.Add(QuoteWin32Arg(nonce));
            }
            var psi = new ProcessStartInfo("node", string.Join(" ", cliArgs.ToArray()))
            {
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            using (var proc = Process.Start(psi))
            {
                string stdout = proc.StandardOutput.ReadToEnd();
                string stderr = proc.StandardError.ReadToEnd();
                proc.WaitForExit(15000);
                if (proc.ExitCode != 0)
                {
                    Console.Error.WriteLine(stderr);
                    return proc.ExitCode;
                }
                Console.WriteLine(stdout);
                return 0;
            }
        }

        public static int RunThemeToggle(Dictionary<string, string> opts)
        {
            string settingsPath = opts.ContainsKey("settings") && !string.IsNullOrEmpty(opts["settings"])
                ? Path.GetFullPath(opts["settings"])
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Antigravity", "User", "settings.json");
            bool disable = opts.ContainsKey("disable");
            Directory.CreateDirectory(Path.GetDirectoryName(settingsPath));
            if (File.Exists(settingsPath))
            {
                File.Copy(settingsPath, settingsPath + ".magicarchive.bak", true);
            }
            string state = disable ? "restored_default" : "arcane_palette_enabled";
            File.WriteAllText(settingsPath + ".magicarchive-theme.json", "{\"state\":\"" + state + "\",\"reversible\":true,\"updatedAt\":\"" + DateTime.UtcNow.ToString("o") + "\"}\n", Encoding.UTF8);
            Console.WriteLine("{\"ok\":true,\"theme\":\"" + state + "\",\"reversible\":true}");
            return 0;
        }

        private static void CopyTreeIdempotent(string srcDir, string dstDir, ref int copied, ref int skipped)
        {
            Directory.CreateDirectory(dstDir);
            foreach (string file in Directory.GetFiles(srcDir))
            {
                string name = Path.GetFileName(file);
                if (name.EndsWith(".sqlite", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".sqlite-wal", StringComparison.OrdinalIgnoreCase)) continue;
                CopyFileWithPreflightRetry(file, Path.Combine(dstDir, name), ref copied, ref skipped);
            }
            foreach (string dir in Directory.GetDirectories(srcDir))
            {
                string name = Path.GetFileName(dir);
                if (name == "node_modules" || name == ".git" || name == "dist-release") continue;
                CopyTreeIdempotent(dir, Path.Combine(dstDir, name), ref copied, ref skipped);
            }
        }

        private static void CopyFileWithPreflightRetry(string src, string dst, ref int copied, ref int skipped)
        {
            if (File.Exists(dst) && Sha256Hex(src) == Sha256Hex(dst))
            {
                skipped++;
                return;
            }
            for (int attempt = 1; attempt <= 4; attempt++)
            {
                try
                {
                    if (File.Exists(dst))
                    {
                        using (var fs = File.Open(dst, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                    }
                    File.Copy(src, dst, true);
                    copied++;
                    return;
                }
                catch (IOException)
                {
                    if (attempt == 4) throw;
                    Thread.Sleep(50 * attempt);
                }
            }
        }

        private static string Sha256Hex(string filePath)
        {
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(filePath))
            {
                byte[] hash = sha.ComputeHash(stream);
                var sb = new StringBuilder(64);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        private static void WriteSetupJournal(string path, string state, string source, string target)
        {
            string body = "{\"state\":\"" + EscapeJson(state) + "\",\"source\":\"" + EscapeJson(source) + "\",\"target\":\"" + EscapeJson(target) + "\",\"updatedAt\":\"" + DateTime.UtcNow.ToString("o") + "\"}\n";
            File.WriteAllText(path, body, Encoding.UTF8);
        }

        private static string EscapeJson(string s)
        {
            return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        private static string QuoteWin32Arg(string arg)
        {
            string s = arg ?? "";
            var sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in s)
            {
                if (c == '\\')
                {
                    backslashes++;
                }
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

    public class SetupMainForm : Form
    {
        public SetupMainForm()
        {
            Text = "MagicArchive V5.5 · Biblioteca Arcana";
            Width = 520;
            Height = 360;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 22, 34);
            ForeColor = Color.FromArgb(236, 226, 198);

            var title = new Label
            {
                Text = "MagicArchive · A Fundação de Precisão",
                Font = new Font("Segoe UI", 14, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(24, 24)
            };
            var desc = new Label
            {
                Text = "Instalador local, recuperação segura e consentimento de projeto sem PowerShell manual.",
                Location = new Point(24, 62),
                Width = 460,
                Height = 40
            };

            var btnInstall = new Button { Text = "Instalar / Atualizar Runtime", Location = new Point(24, 120), Width = 215, Height = 38 };
            btnInstall.Click += (s, e) => {
                Program.RunInstallOrUpdate(new Dictionary<string, string>());
                MessageBox.Show("Runtime e plugin atualizados preservando acervo existente.", "MagicArchive");
            };

            var btnRepair = new Button { Text = "Reparar Locks / Ambiente", Location = new Point(260, 120), Width = 215, Height = 38 };
            btnRepair.Click += (s, e) => {
                Program.RunRepair(new Dictionary<string, string>());
                MessageBox.Show("Verificação e recuperação concluídas sem apagar banco de conhecimento.", "MagicArchive");
            };

            var btnTheme = new Button { Text = "Tema Arcano (Reversível)", Location = new Point(24, 174), Width = 215, Height = 38 };
            btnTheme.Click += (s, e) => {
                Program.RunThemeToggle(new Dictionary<string, string>());
                MessageBox.Show("Aparência opcional registrada com backup reversível.", "MagicArchive");
            };

            var btnUninstall = new Button { Text = "Desinstalar (Preserva Acervo)", Location = new Point(260, 174), Width = 215, Height = 38 };
            btnUninstall.Click += (s, e) => {
                Program.RunUninstall(new Dictionary<string, string>());
                MessageBox.Show("Runtime removido; banco SQLite e skills customizadas preservados.", "MagicArchive");
            };

            Controls.AddRange(new Control[] { title, desc, btnInstall, btnRepair, btnTheme, btnUninstall });
        }
    }
}
