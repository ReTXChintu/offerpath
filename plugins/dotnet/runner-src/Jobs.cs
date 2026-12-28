using System.Diagnostics;
using System.Reflection;
using System.Text;

namespace Lab;

public sealed class JobContext
{
    public Assembly? Assembly { get; set; }
    public StringWriter Console { get; } = new();
    public Dictionary<string, string> ContentFiles { get; init; } = new();
    public string? Environment { get; init; }
}

public static class Jobs
{
    public static JobContext? Current { get; private set; }

    /// <summary>Set when learner code is stuck on a thread we cannot stop. The runner then exits and Node starts a new one.</summary>
    public static volatile bool Poisoned;

    public static async Task WarmupAsync()
    {
        Compiler.Warmup();
        // Compile and start a tiny web app once, so the first real check is fast.
        var files = new Dictionary<string, string>
        {
            ["Program.cs"] = """
                var builder = WebApplication.CreateBuilder(args);
                builder.Services.AddControllers();
                var app = builder.Build();
                app.MapGet("/", () => Results.Ok(new { hello = "world" }));
                app.Run();
                """,
        };
        var ctx = new JobContext();
        await WithContext(ctx, async () =>
        {
            var c = Compiler.Compile(files);
            ctx.Assembly = c.Assembly;
            if (c.Assembly == null) return;
            await using var app = await LabHost.StartAsync(c.Assembly);
            await app.Get("/");
        });
        var tests = Compiler.Compile(new Dictionary<string, string>
        {
            ["Tests.cs"] = "using Xunit; public class T { [Theory][InlineData(1)] public void A(int x) => Assert.Equal(1, x); }",
        });
        try { await EfWarmup.RunAsync(); } catch { /* warm-up only */ }
        if (tests.Assembly != null) await WithContext(new JobContext { Assembly = tests.Assembly }, () => TestRunner.RunAllAsync(tests.Assembly));
    }

    public static async Task<object> HandleAsync(JobRequest req)
    {
        var sw = Stopwatch.StartNew();
        var ctx = new JobContext
        {
            ContentFiles = req.Files.Where(f => !f.Key.EndsWith(".cs")).ToDictionary(f => f.Key, f => f.Value),
            Environment = req.Environment,
        };
        object result = await WithContext(ctx, () => (req.Kind, req.Action) switch
        {
            ("tests", "check") => TestsCheck(req, ctx),
            ("tests", _) => TestsRun(req, ctx),
            (_, "check") => Check(req, ctx),
            ("web", _) => WebRun(req, ctx),
            _ => CodeRun(req, ctx),
        });
        return new Envelope(result, sw.ElapsedMilliseconds);
    }

    public sealed record Envelope(object Result, long DurationMs);

    static async Task<T> WithContext<T>(JobContext ctx, Func<Task<T>> body)
    {
        var oldOut = System.Console.Out;
        var oldErr = System.Console.Error;
        var writer = TextWriter.Synchronized(ctx.Console);
        System.Console.SetOut(writer);
        System.Console.SetError(writer);
        Current = ctx;
        try { return await body(); }
        finally
        {
            Current = null;
            System.Console.SetOut(oldOut);
            System.Console.SetError(oldErr);
        }
    }

    static Task WithContext(JobContext ctx, Func<Task> body) => WithContext(ctx, async () => { await body(); return 0; });

    static object CompileFailed(CompileResult c)
    {
        var mine = c.Errors.Where(e => !e.Hidden).ToList();
        if (mine.Count > 0)
            return new { ok = false, passed = false, compileErrors = mine.Take(12), warnings = c.Warnings.Take(10) };
        // Only the hidden checks failed to compile: the learner renamed or removed something.
        var hidden = c.Errors.Take(6).Select(e => e.Message).Distinct();
        return new
        {
            ok = false,
            passed = false,
            error = "Your code compiles, but the checks could not use it. Keep the class, method and property names (and their types) from the task.\n"
                + string.Join("\n", hidden.Select(m => "• " + m)),
            warnings = c.Warnings.Take(10),
        };
    }

    // ---------------- plain C# ----------------
    static async Task<object> CodeRun(JobRequest req, JobContext ctx)
    {
        var c = Compiler.Compile(req.Files, req.Sources);
        if (!c.Ok) return CompileFailed(c);
        ctx.Assembly = c.Assembly;
        var entry = FindMain(c.Assembly!);
        if (entry == null)
            return new { ok = true, output = "", note = "Nothing to run: this file has no top-level statements or Main method. Press Check to test your code.", warnings = c.Warnings.Take(10), compileMs = c.Ms };

        string? error = null;
        var task = Task.Factory.StartNew(() =>
        {
            var ret = entry.Invoke(null, entry.GetParameters().Length == 0 ? null : new object[] { Array.Empty<string>() });
            if (ret is Task t) t.GetAwaiter().GetResult();
        }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        var done = await Task.WhenAny(task, Task.Delay(req.TimeoutMs));
        if (done != task)
        {
            Poisoned = true;
            error = $"Stopped after {req.TimeoutMs / 1000} seconds. Is there an endless loop?";
        }
        else if (task.IsFaulted) error = "Your code threw an exception:\n" + Compiler.Describe(task.Exception!.InnerException!);
        return new { ok = error == null, output = ctx.Console.ToString(), error, warnings = c.Warnings.Take(10), compileMs = c.Ms };
    }

    static MethodInfo? FindMain(Assembly asm)
    {
        if (asm.EntryPoint != null) return asm.EntryPoint;
        foreach (var t in asm.GetTypes())
        {
            var m = t.GetMethod("Main", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
            if (m != null && (m.GetParameters().Length == 0 || m.GetParameters()[0].ParameterType == typeof(string[]))) return m;
        }
        return null;
    }

    // ---------------- web: run demo requests ----------------
    static async Task<object> WebRun(JobRequest req, JobContext ctx)
    {
        var c = Compiler.Compile(req.Files, req.Sources);
        if (!c.Ok) return CompileFailed(c);
        ctx.Assembly = c.Assembly;
        var requests = new List<object>();
        string? error = null;
        LabApp? app = null;
        try
        {
            app = await LabHost.StartAsync(c.Assembly!, timeoutMs: req.TimeoutMs);
            foreach (var d in req.Demo)
            {
                try
                {
                    var r = await app.Send(d.Method, d.Path, string.IsNullOrEmpty(d.Body) ? null : d.Body, d.Headers);
                    var headers = r.Raw.Headers.Concat(r.Raw.Content.Headers)
                        .Where(h => h.Key is not ("Date" or "Server" or "Transfer-Encoding"))
                        .ToDictionary(h => h.Key, h => string.Join(", ", h.Value));
                    requests.Add(new { d.Method, d.Path, requestBody = d.Body, status = r.Status, reason = Expect.Reason(r.Status), headers, body = r.Text.Length > 4000 ? r.Text[..4000] + "…" : r.Text });
                }
                catch (Exception ex)
                {
                    requests.Add(new { d.Method, d.Path, requestBody = d.Body, error = ex is LabException ? ex.Message : Compiler.Describe(ex) });
                }
            }
        }
        catch (Exception ex) { error = ex is LabException ? ex.Message : Compiler.Describe(ex); }
        finally
        {
            if (app != null) await app.DisposeAsync();
        }
        return new
        {
            ok = error == null,
            error,
            requests,
            output = ctx.Console.ToString(),
            logs = app?.Logs.Interesting.Select(FormatLog).Take(60),
            warnings = c.Warnings.Take(10),
            compileMs = c.Ms,
        };
    }

    public static string FormatLog(LogEntry e)
    {
        var level = e.Level switch
        {
            LogLevel.Trace => "trce", LogLevel.Debug => "dbug", LogLevel.Information => "info",
            LogLevel.Warning => "warn", LogLevel.Error => "fail", LogLevel.Critical => "crit", _ => "",
        };
        return $"{level}: {e.Category}\n      {e.Message}" + (e.Exception != null ? $"\n      {e.Exception.GetType().Name}: {e.Exception.Message}" : "");
    }

    // ---------------- hidden checks ----------------
    static async Task<object> Check(JobRequest req, JobContext ctx)
    {
        var c = Compiler.Compile(req.Files, req.Sources.Concat(req.Checks).ToDictionary(k => k.Key, v => v.Value));
        if (!c.Ok) return CompileFailed(c);
        ctx.Assembly = c.Assembly;
        var checksType = c.Assembly!.GetType("LabChecks.Checks") ?? throw new InvalidOperationException("Lesson has no LabChecks.Checks class");
        var methods = checksType.GetMethods(BindingFlags.Public | BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttribute<CheckAttribute>() != null)
            .OrderBy(m => m.MetadataToken)
            .ToList();
        var instance = methods.Any(m => !m.IsStatic) ? Activator.CreateInstance(checksType) : null;
        var results = new List<object>();
        foreach (var m in methods)
        {
            var name = m.GetCustomAttribute<CheckAttribute>()!.Name;
            if (Poisoned) { results.Add(new { name, ok = false, message = "Skipped: an earlier check got stuck." }); continue; }
            var task = Task.Run(async () =>
            {
                var ret = m.Invoke(m.IsStatic ? null : instance, null);
                if (ret is Task t) await t;
            });
            var done = await Task.WhenAny(task, Task.Delay(req.TimeoutMs));
            if (done != task)
            {
                Poisoned = true;
                results.Add(new { name, ok = false, message = $"Stopped after {req.TimeoutMs / 1000} seconds. Is there an endless loop, or an await that never finishes?" });
                continue;
            }
            if (!task.IsFaulted) { results.Add(new { name, ok = true }); continue; }
            var ex = task.Exception!.InnerException!;
            while (ex is TargetInvocationException { InnerException: { } inner }) ex = inner;
            var msg = ex switch
            {
                CheckFailed cf => cf.Message,
                LabException le => le.Message,
                _ => "Your code threw an exception: " + Compiler.Describe(ex),
            };
            var failed = ex as CheckFailed;
            results.Add(new { name, ok = false, message = msg, expected = failed?.Expected, got = failed?.Got });
        }
        if (instance is IAsyncDisposable ad) await ad.DisposeAsync();
        else if (instance is IDisposable d) d.Dispose();
        var passed = results.All(r => (bool)r.GetType().GetProperty("ok")!.GetValue(r)!);
        return new { ok = passed, passed, checks = results, output = ctx.Console.ToString(), warnings = c.Warnings.Take(10), compileMs = c.Ms };
    }

    // ---------------- learner-written tests ----------------
    static async Task<object> TestsRun(JobRequest req, JobContext ctx)
    {
        var c = Compiler.Compile(req.Files, req.Sources);
        if (!c.Ok) return CompileFailed(c);
        ctx.Assembly = c.Assembly;
        var tests = await TestRunner.RunAllAsync(c.Assembly!);
        return Summary(tests, ctx.Console.ToString(), c);
    }

    static object Summary(List<TestResult> tests, string output, CompileResult? c = null)
    {
        int passed = tests.Count(t => t.Status == "passed"), failed = tests.Count(t => t.Status == "failed");
        return new
        {
            ok = failed == 0 && passed > 0,
            passed,
            failed,
            total = tests.Count,
            tests,
            output,
            warnings = c?.Warnings.Take(10),
        };
    }

    static async Task<object> TestsCheck(JobRequest req, JobContext ctx)
    {
        var c = Compiler.Compile(req.Files, req.Sources);
        if (!c.Ok) return CompileFailed(c);
        ctx.Assembly = c.Assembly;
        // Compile the mutants on other cores while the tests run on the correct code.
        var mutantBuilds = req.Mutants.Select(m => Task.Run(() => Compiler.Compile(req.Files, m.Sources))).ToList();
        var mainTests = await TestRunner.RunAllAsync(c.Assembly!);
        var mainOk = mainTests.Count > 0 && mainTests.All(t => t.Status != "failed") && mainTests.Any(t => t.Status == "passed");
        var mutants = new List<object>();
        if (mainOk && !Poisoned)
        {
            // Mutants are independent, so run a few at a time.
            using var gate = new SemaphoreSlim(Math.Clamp(Environment.ProcessorCount / 2, 1, 4));
            var runs = req.Mutants.Select(async (m, i) =>
            {
                var mc = await mutantBuilds[i];
                if (!mc.Ok) return (object)new { m.Id, m.Message, killed = true, failedTests = new[] { "(did not compile)" } };
                await gate.WaitAsync();
                try
                {
                    if (Poisoned) return new { m.Id, m.Message, killed = false, failedTests = new List<string> { "(skipped: an earlier run got stuck)" } };
                    var r = await TestRunner.RunAllAsync(mc.Assembly!);
                    var failed = r.Where(t => t.Status == "failed").Select(t => t.Name).ToList();
                    return new { m.Id, m.Message, killed = failed.Count > 0, failedTests = failed };
                }
                finally { gate.Release(); }
            }).ToList();
            mutants.AddRange(await Task.WhenAll(runs));
        }
        else
        {
            try { await Task.WhenAll(mutantBuilds); } catch { /* not needed */ }
        }
        var killedAll = mutants.Count == req.Mutants.Count && mutants.All(x => (bool)x.GetType().GetProperty("killed")!.GetValue(x)!);
        return new
        {
            ok = mainOk && killedAll,
            passed = mainOk && killedAll,
            main = Summary(mainTests, ctx.Console.ToString(), c),
            mutants,
            warnings = c.Warnings.Take(10),
        };
    }
}
