using System.Collections.Concurrent;
using System.Collections.Immutable;
using System.Reflection;
using System.Runtime.Loader;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Emit;
using Microsoft.CodeAnalysis.Text;

namespace Lab;

public sealed record Diag(string File, int Line, int Column, string Id, string Message, bool Hidden);

public sealed class CompileResult
{
    public Assembly? Assembly { get; init; }
    public List<Diag> Errors { get; init; } = new();
    public List<Diag> Warnings { get; init; } = new();
    public long Ms { get; init; }
    public bool Ok => Assembly != null;
}

public static class Compiler
{
    // Same implicit usings as a new "dotnet new webapi" project (Microsoft.NET.Sdk.Web).
    public const string GlobalUsings = """
        global using System;
        global using System.Collections.Generic;
        global using System.IO;
        global using System.Linq;
        global using System.Net.Http;
        global using System.Net.Http.Json;
        global using System.Threading;
        global using System.Threading.Tasks;
        global using Microsoft.AspNetCore.Builder;
        global using Microsoft.AspNetCore.Hosting;
        global using Microsoft.AspNetCore.Http;
        global using Microsoft.AspNetCore.Routing;
        global using Microsoft.Extensions.Configuration;
        global using Microsoft.Extensions.DependencyInjection;
        global using Microsoft.Extensions.Hosting;
        global using Microsoft.Extensions.Logging;
        [assembly: System.Runtime.CompilerServices.InternalsVisibleTo("DynamicProxyGenAssembly2")]
        """;

    static readonly CSharpParseOptions ParseOptions = new(LanguageVersion.CSharp12, DocumentationMode.None);
    static readonly Lazy<ImmutableArray<MetadataReference>> References = new(LoadReferences);
    static readonly ConcurrentDictionary<string, Assembly> Loaded = new();
    static int counter;

    static Compiler()
    {
        // Libraries such as MVC load the "application" assembly by name. Our assemblies live
        // only in memory, so answer those lookups ourselves.
        AssemblyLoadContext.Default.Resolving += (_, name) => name.Name != null && Loaded.TryGetValue(name.Name, out var a) ? a : null;
        AppDomain.CurrentDomain.AssemblyResolve += (_, e) =>
        {
            var n = new AssemblyName(e.Name).Name;
            return n != null && Loaded.TryGetValue(n, out var a) ? a : null;
        };
    }

    static ImmutableArray<MetadataReference> LoadReferences()
    {
        var tpa = ((string?)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries);
        var list = new List<MetadataReference>();
        foreach (var path in tpa)
        {
            var file = Path.GetFileName(path);
            if (file.StartsWith("Microsoft.CodeAnalysis", StringComparison.OrdinalIgnoreCase)) continue; // keep learner code away from Roslyn itself
            if (file.StartsWith("Microsoft.VisualBasic", StringComparison.OrdinalIgnoreCase)) continue;
            try { list.Add(MetadataReference.CreateFromFile(path)); } catch { /* not a managed assembly */ }
        }
        return list.ToImmutableArray();
    }

    public static void Warmup() => _ = References.Value;

    /// <param name="learner">Files the learner edits (errors are shown with their line numbers).</param>
    /// <param name="support">Files the lab adds: code under test, hidden checks.</param>
    public static CompileResult Compile(IDictionary<string, string> learner, IDictionary<string, string>? support = null, bool forceDll = false)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var trees = new List<SyntaxTree> { CSharpSyntaxTree.ParseText(SourceText.From(GlobalUsings, System.Text.Encoding.UTF8), ParseOptions, path: "__GlobalUsings.cs") };
        var hidden = new HashSet<string>();
        foreach (var (name, text) in learner.Where(f => f.Key.EndsWith(".cs")))
            trees.Add(CSharpSyntaxTree.ParseText(SourceText.From(text, System.Text.Encoding.UTF8), ParseOptions, path: name));
        if (support != null)
            foreach (var (name, text) in support.Where(f => f.Key.EndsWith(".cs")))
            {
                trees.Add(CSharpSyntaxTree.ParseText(SourceText.From(text, System.Text.Encoding.UTF8), ParseOptions, path: name));
                hidden.Add(name);
            }

        bool hasTopLevel = !forceDll && trees.Any(t => t.GetRoot().ChildNodes().OfType<GlobalStatementSyntax>().Any());
        var asmName = $"LabCode{Interlocked.Increment(ref counter)}";
        var options = new CSharpCompilationOptions(
                hasTopLevel ? OutputKind.ConsoleApplication : OutputKind.DynamicallyLinkedLibrary,
                nullableContextOptions: NullableContextOptions.Enable,
                optimizationLevel: OptimizationLevel.Debug,
                allowUnsafe: false,
                concurrentBuild: true)
            .WithSpecificDiagnosticOptions(new Dictionary<string, ReportDiagnostic>
            {
                ["CS1701"] = ReportDiagnostic.Suppress,
                ["CS1702"] = ReportDiagnostic.Suppress,
                ["CS8019"] = ReportDiagnostic.Suppress, // unnecessary using
            });

        var compilation = CSharpCompilation.Create(asmName, trees, References.Value, options);
        using var pe = new MemoryStream();
        using var pdb = new MemoryStream();
        EmitResult emit = compilation.Emit(pe, pdb, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.PortablePdb));

        var errors = new List<Diag>();
        var warnings = new List<Diag>();
        foreach (var d in emit.Diagnostics)
        {
            if (d.Severity == DiagnosticSeverity.Hidden || d.Severity == DiagnosticSeverity.Info) continue;
            var span = d.Location.GetLineSpan();
            var file = span.Path ?? "";
            var diag = new Diag(file, span.StartLinePosition.Line + 1, span.StartLinePosition.Character + 1, d.Id, d.GetMessage(), hidden.Contains(file) || file.StartsWith("__"));
            if (d.Severity == DiagnosticSeverity.Error) errors.Add(diag);
            else if (d.Severity == DiagnosticSeverity.Warning && !diag.Hidden && learner.ContainsKey(file)) warnings.Add(diag);
        }
        if (!emit.Success)
            return new CompileResult { Errors = errors, Warnings = warnings, Ms = sw.ElapsedMilliseconds };

        var asm = Assembly.Load(pe.ToArray(), pdb.ToArray());
        Loaded[asmName] = asm;
        return new CompileResult { Assembly = asm, Warnings = warnings, Ms = sw.ElapsedMilliseconds };
    }

    // Turns an exception into short text that points at the learner's own lines.
    public static string Describe(Exception ex)
    {
        while ((ex is TargetInvocationException || ex is AggregateException) && ex.InnerException != null) ex = ex.InnerException;
        var msg = $"{ex.GetType().Name}: {ex.Message}";
        var where = Where(ex);
        if (where != null) msg += $"\n   at {where}";
        if (ex.InnerException != null && ex is not Xunit.Sdk.XunitException)
            msg += $"\n   inner: {ex.InnerException.GetType().Name}: {ex.InnerException.Message}";
        return msg;
    }

    static readonly Regex FrameLine = new(@"in (?<file>[^:\\/]*?\.cs):line (?<line>\d+)", RegexOptions.Compiled);

    public static string? Where(Exception ex)
    {
        var st = ex.StackTrace ?? "";
        foreach (var raw in st.Split('\n'))
        {
            var m = FrameLine.Match(raw);
            if (!m.Success) continue;
            var file = m.Groups["file"].Value;
            if (file.StartsWith("__") || file.Equals("Checks.cs", StringComparison.OrdinalIgnoreCase)) continue;
            var method = raw.Trim();
            method = method.StartsWith("at ") ? method[3..] : method;
            var cut = method.IndexOf(" in ", StringComparison.Ordinal);
            if (cut > 0) method = method[..cut];
            method = method.Replace("Program.<Main>$", "top-level code").Replace("Program.<<Main>$>", "top-level code ");
            return $"{file} line {m.Groups["line"].Value} ({method})";
        }
        return null;
    }
}
