using System.Collections.Immutable;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace MagicArchive.Roslyn;

internal record FileInput(string Path, string AbsolutePath, string Sha256);
internal record Input(string AssemblyName, string LanguageVersion, bool AllowUnsafe, string[] Defines, FileInput[] Sources, FileInput[] References);
internal record Declaration(string Path, int Line);
internal record Member(string Name, string Kind, string Signature, string? Type);
internal record TypeInfo(string Id, string Kind, string? BaseType, string[] Interfaces, Declaration[] Declarations, Member[] Members);
internal record Edge(string FromType, string ToAssembly, string ToSymbol, string Kind);
internal record Problem(string Id, string Severity, string? Path, int? Line);
internal record Result(string AssemblyName, string RoslynVersion, string LanguageVersion, int SourceCount, int ReferenceCount, int ErrorCount, int WarningCount, int UnresolvedNameCount, bool Truncated, TypeInfo[] Types, Edge[] Edges, Problem[] Diagnostics, bool UnityCompilationVerified);

internal static class Program
{
    private const int MaxSourceBytes = 16 * 1024 * 1024;
    private const int MaxReferenceBytes = 128 * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true };
    private static string Sha(byte[] data) => Convert.ToHexString(SHA256.HashData(data)).ToLowerInvariant();
    private static string TypeName(ITypeSymbol t) => t.ToDisplayString(SymbolDisplayFormat.FullyQualifiedFormat);
    private static string SymbolId(ISymbol s) => s.ToDisplayString(SymbolDisplayFormat.CSharpErrorMessageFormat);

    // The launcher supplies an explicit bounded manifest. Read bytes, verify
    // hashes, never load these DLLs as executing assemblies or run analyzers.
    private static byte[] Read(FileInput f, ref long bytes, int maxTotal, int maxFile)
    {
        if (f.Path.Length > 1024 || !Path.IsPathFullyQualified(f.AbsolutePath)) throw new InvalidDataException("Invalid file binding");
        var fi = new FileInfo(f.AbsolutePath);
        if (!fi.Exists || (fi.Attributes & FileAttributes.ReparsePoint) != 0 || fi.Length > maxFile || bytes + fi.Length > maxTotal)
            throw new InvalidDataException("File exceeds read budget or is unavailable");
        var result = File.ReadAllBytes(f.AbsolutePath);
        bytes += result.Length;
        if (result.Length != fi.Length || bytes > maxTotal || Sha(result) != f.Sha256)
            throw new InvalidDataException("File changed");
        return result;
    }

    private static Member DescribeMember(ISymbol m)
    {
        var type = m switch { IFieldSymbol f => f.Type, IPropertySymbol p => p.Type, IMethodSymbol method => method.ReturnType, IEventSymbol e => e.Type, _ => null };
        return new Member(m.Name, m.Kind.ToString(), SymbolId(m), type == null ? null : TypeName(type));
    }

    internal static Result Analyze(Input input)
    {
        if (input.Sources.Length is < 1 or > 1024 || input.References.Length > 256 || input.Defines.Length > 512 ||
            input.AssemblyName.Length is < 1 or > 200 || !LanguageVersionFacts.TryParse(input.LanguageVersion, out var lang))
            throw new InvalidDataException("Invalid assembly context");
        if (input.Sources.Select(f => f.Path).Distinct(StringComparer.Ordinal).Count() != input.Sources.Length)
            throw new InvalidDataException("Duplicate sources");
        if (input.Defines.Any(d => !SyntaxFacts.IsValidIdentifier(d))) throw new InvalidDataException("Invalid defines");

        long sourceBytes = 0, referenceBytes = 0;
        var parseOptions = new CSharpParseOptions(lang, preprocessorSymbols: input.Defines);
        var sources = input.Sources.Select(f =>
        {
            var bytes = Read(f, ref sourceBytes, MaxSourceBytes, 1024 * 1024);
            var content = new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF');
            return CSharpSyntaxTree.ParseText(content, parseOptions, path: f.Path, encoding: Encoding.UTF8);
        }).ToArray();
        var refs = input.References.Select(f =>
            MetadataReference.CreateFromImage(ImmutableArray.CreateRange(Read(f, ref referenceBytes, MaxReferenceBytes, 32 * 1024 * 1024)))).ToArray();
        var compilation = CSharpCompilation.Create(input.AssemblyName, sources, refs,
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, allowUnsafe: input.AllowUnsafe));
        // Binding and diagnostics only. Never Emit, build a user csproj, invoke
        // source generators or execute project code.
        var diagnostics = compilation.GetDiagnostics();
        var types = new Dictionary<INamedTypeSymbol, List<Declaration>>(SymbolEqualityComparer.Default);
        bool truncated = false;
        int unresolved = 0, namesVisited = 0, memberBudget = 25000;
        var edges = new HashSet<Edge>();
        foreach (var tree in sources)
        {
            var model = compilation.GetSemanticModel(tree);
            foreach (var node in tree.GetRoot().DescendantNodes().OfType<BaseTypeDeclarationSyntax>())
            {
                if (model.GetDeclaredSymbol(node) is not INamedTypeSymbol symbol) continue;
                if (!types.TryGetValue(symbol, out var declarations))
                {
                    if (types.Count >= 5000) { truncated = true; continue; }
                    declarations = new List<Declaration>(); types.Add(symbol, declarations);
                }
                if (declarations.Count >= 64) { truncated = true; continue; }
                declarations.Add(new Declaration(tree.FilePath, node.GetLocation().GetLineSpan().StartLinePosition.Line + 1));
            }
            foreach (var name in tree.GetRoot().DescendantNodes().OfType<SimpleNameSyntax>())
            {
                if (++namesVisited > 150000) { truncated = true; break; }
                var container = name.Ancestors().OfType<BaseTypeDeclarationSyntax>().FirstOrDefault();
                if (container == null || model.GetDeclaredSymbol(container) is not INamedTypeSymbol owner) continue;
                var symbol = model.GetSymbolInfo(name).Symbol;
                if (symbol == null) { unresolved++; continue; }
                if (symbol.ContainingAssembly == null || symbol.Kind is SymbolKind.Local or SymbolKind.Parameter or SymbolKind.Namespace or SymbolKind.TypeParameter) continue;
                if (edges.Count >= 25000) { truncated = true; break; }
                edges.Add(new Edge(TypeName(owner), symbol.ContainingAssembly.Identity.Name, SymbolId(symbol), symbol.Kind.ToString()));
            }
        }
        var descriptions = new List<TypeInfo>();
        foreach (var (symbol, declarations) in types.OrderBy(p => TypeName(p.Key), StringComparer.Ordinal))
        {
            var declared = symbol.GetMembers().Where(m => !m.IsImplicitlyDeclared && m.Locations.Any(l => l.IsInSource)).ToArray();
            var count = Math.Min(Math.Min(1000, memberBudget), declared.Length);
            if (count != declared.Length) truncated = true;
            memberBudget -= count;
            descriptions.Add(new TypeInfo(TypeName(symbol), symbol.TypeKind.ToString(),
                symbol.BaseType is { TypeKind: not TypeKind.Error } b ? TypeName(b) : null,
                symbol.Interfaces.Where(i => i.TypeKind != TypeKind.Error).Select(TypeName).ToArray(),
                declarations.OrderBy(d => d.Path, StringComparer.Ordinal).ThenBy(d => d.Line).ToArray(),
                declared.Take(count).Select(DescribeMember).ToArray()));
        }
        if (diagnostics.Length > 1000) truncated = true;
        var problems = diagnostics.Take(1000).Select(d =>
        {
            var line = d.Location.IsInSource ? d.Location.GetLineSpan() : default;
            return new Problem(d.Id, d.Severity.ToString(), d.Location.IsInSource ? line.Path : null,
                d.Location.IsInSource ? line.StartLinePosition.Line + 1 : null);
        }).ToArray();
        return new Result(input.AssemblyName, typeof(CSharpCompilation).Assembly.GetName().Version?.ToString() ?? "unknown",
            lang.ToDisplayString(), sources.Length, refs.Length, diagnostics.Count(d => d.Severity == DiagnosticSeverity.Error),
            diagnostics.Count(d => d.Severity == DiagnosticSeverity.Warning), unresolved, truncated, descriptions.ToArray(),
            edges.OrderBy(e => e.FromType, StringComparer.Ordinal).ThenBy(e => e.ToAssembly, StringComparer.Ordinal).ThenBy(e => e.ToSymbol, StringComparer.Ordinal).ThenBy(e => e.Kind, StringComparer.Ordinal).ToArray(),
            problems, false);
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
    private static void SelfTest()
    {
        var dir = Path.Combine(Path.GetTempPath(), "ma-roslyn-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            FileInput FileFixture(string name, string text)
            {
                var path = Path.Combine(dir, name); File.WriteAllText(path, text);
                return new FileInput(name, path, Sha(File.ReadAllBytes(path)));
            }
            var core = typeof(object).Assembly.Location;
            var coreRef = new FileInput("fixture-corelib.dll", core, Sha(File.ReadAllBytes(core)));
            var a = FileFixture("a.cs", "namespace One { public class Base<T> { public T Value; } public partial class Child : Base<int> { public int Read() => Value; } } namespace Two { public class Base<T> {} }");
            var b = FileFixture("b.cs", "namespace One { public partial class Child { #if FLAG\n public string Label => \"ok\";\n #endif\n } }".Replace("{ #if", "{\n#if"));
            var input = new Input("Fixture", "9.0", false, new[] { "FLAG" }, new[] { a, b }, new[] { coreRef });
            var result = Analyze(input);
            Require(result.ErrorCount == 0, "fixture diagnostics");
            var child = result.Types.Single(t => t.Id == "global::One.Child");
            Require(child.BaseType == "global::One.Base<int>" && child.Declarations.Length == 2, "generic inheritance and partial type");
            Require(child.Members.Any(m => m.Name == "Label") && result.Types.Any(t => t.Id == "global::Two.Base<T>"), "defines and homonyms");
            Require(result.Edges.Any(e => e.FromType == child.Id && e.ToSymbol.Contains("Value")), "resolved member dependency");
            var missing = Analyze(input with { References = Array.Empty<FileInput>() });
            Require(missing.ErrorCount > 0 && !missing.UnityCompilationVerified, "missing reference degrades");
            var inactive = Analyze(input with { Defines = Array.Empty<string>() });
            Require(!inactive.Types.Single(t => t.Id == child.Id).Members.Any(m => m.Name == "Label"), "inactive define excluded");
            try { Analyze(input with { Sources = new[] { a with { Sha256 = new string('0',64) } } }); throw new InvalidOperationException("tampered input accepted"); }
            catch (InvalidDataException) { }
            Console.WriteLine("Roslyn semantic self-test passed");
        }
        finally { Directory.Delete(dir, true); }
    }

    public static int Main(string[] args)
    {
        try
        {
            if (args.SequenceEqual(new[] { "--self-test" })) { SelfTest(); return 0; }
            if (args.Length != 0) throw new InvalidDataException("Unexpected arguments");
            // Bounded input; no raw source or arbitrary diagnostic messages in output.
            var buffer = new char[4096]; var input = new StringBuilder();
            int count;
            while ((count = Console.In.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (input.Length + count > 4 * 1024 * 1024) throw new InvalidDataException("Context too large");
                input.Append(buffer, 0, count);
            }
            var request = JsonSerializer.Deserialize<Input>(input.ToString(), Json) ?? throw new InvalidDataException("Missing context");
            Console.WriteLine(JsonSerializer.Serialize(Analyze(request), Json));
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(args.SequenceEqual(new[] { "--self-test" }) ? "Roslyn self-test failed: " + e : "Roslyn context unavailable or invalid; no compilation proof."); return 1; }
    }
}
