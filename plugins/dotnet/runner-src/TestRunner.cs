using System.Globalization;
using System.Reflection;
using System.Text;
using Xunit.Abstractions;

namespace Lab;

public sealed record TestResult(string Name, string Status, string? Error);

/// <summary>
/// A small in-process test runner for xUnit and NUnit tests compiled in memory.
/// It follows the real rules that matter in interviews: xUnit makes a new class instance per test
/// (constructor = setup, Dispose = teardown, IClassFixture shared per class); NUnit uses one instance
/// per fixture with [SetUp]/[TearDown] around each test.
/// </summary>
public static class TestRunner
{
    public const int TestTimeoutMs = 5000;

    public static async Task<List<TestResult>> RunAllAsync(Assembly asm)
    {
        var results = new List<TestResult>();
        var types = asm.GetTypes()
            .Where(t => t.IsClass && !t.IsAbstract && !t.Name.Contains('<') && !t.IsGenericTypeDefinition)
            .OrderBy(t => t.MetadataToken)
            .ToList();
        var multipleClasses = types.Count(HasTests) > 1;
        foreach (var type in types)
        {
            if (IsXunitClass(type)) results.AddRange(await RunXunitClass(type, multipleClasses));
            else if (IsNunitClass(type)) results.AddRange(await RunNunitClass(type, multipleClasses));
            if (Jobs.Poisoned) break;
        }
        return results;
    }

    static bool HasTests(Type t) => IsXunitClass(t) || IsNunitClass(t);

    static IEnumerable<MethodInfo> Methods(Type t) =>
        t.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly)
            .OrderBy(m => m.MetadataToken);

    // ---------------- xUnit ----------------
    static bool IsXunitClass(Type t) => Methods(t).Any(m => m.GetCustomAttributes<Xunit.FactAttribute>().Any());

    static async Task<List<TestResult>> RunXunitClass(Type type, bool prefix)
    {
        var results = new List<TestResult>();
        var fixtures = new Dictionary<Type, object>();
        try
        {
            foreach (var i in type.GetInterfaces().Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(Xunit.IClassFixture<>)))
            {
                var ft = i.GetGenericArguments()[0];
                var fixture = Activator.CreateInstance(ft)!;
                if (fixture is Xunit.IAsyncLifetime al) await al.InitializeAsync();
                fixtures[ft] = fixture;
            }
        }
        catch (Exception ex)
        {
            results.Add(new TestResult(type.Name, "failed", "The class fixture could not be created: " + Compiler.Describe(ex)));
            return results;
        }

        foreach (var method in Methods(type))
        {
            var fact = method.GetCustomAttribute<Xunit.FactAttribute>(inherit: true);
            if (fact == null) continue;
            var baseName = (prefix ? type.Name + "." : "") + method.Name;
            if (fact.Skip != null) { results.Add(new TestResult(baseName, "skipped", fact.Skip)); continue; }

            var rows = new List<object?[]?>();
            if (fact is Xunit.TheoryAttribute)
            {
                foreach (var data in method.GetCustomAttributes<Xunit.Sdk.DataAttribute>(inherit: true))
                {
                    try { rows.AddRange(data.GetData(method)); }
                    catch (Exception ex) { results.Add(new TestResult(baseName, "failed", "Could not read the test data: " + Compiler.Describe(ex))); }
                }
                if (rows.Count == 0) { results.Add(new TestResult(baseName, "failed", "A [Theory] needs data, for example [InlineData(1, 2)].")); continue; }
            }
            else rows.Add(null);

            foreach (var row in rows)
            {
                var name = row == null ? baseName : $"{baseName}({string.Join(", ", row.Select(FormatArg))})";
                results.Add(await RunOne(name, async () =>
                {
                    var instance = method.IsStatic ? null : CreateXunitInstance(type, fixtures);
                    try
                    {
                        if (instance is Xunit.IAsyncLifetime al) await al.InitializeAsync();
                        await Invoke(method, instance, row);
                        if (instance is Xunit.IAsyncLifetime al2) await al2.DisposeAsync();
                    }
                    finally
                    {
                        if (instance is IAsyncDisposable ad) await ad.DisposeAsync();
                        else if (instance is IDisposable d) d.Dispose();
                    }
                }));
                if (Jobs.Poisoned) return results;
            }
        }
        foreach (var f in fixtures.Values)
        {
            try
            {
                if (f is Xunit.IAsyncLifetime al) await al.DisposeAsync();
                if (f is IAsyncDisposable ad) await ad.DisposeAsync(); else if (f is IDisposable d) d.Dispose();
            }
            catch { }
        }
        return results;
    }

    static object CreateXunitInstance(Type type, Dictionary<Type, object> fixtures)
    {
        var ctor = type.GetConstructors().OrderByDescending(c => c.GetParameters().Length).FirstOrDefault()
            ?? throw new InvalidOperationException($"{type.Name} needs a public constructor.");
        var args = ctor.GetParameters().Select(p =>
        {
            if (fixtures.TryGetValue(p.ParameterType, out var f)) return f;
            if (p.ParameterType == typeof(ITestOutputHelper)) return new OutputHelper();
            throw new InvalidOperationException($"xUnit cannot fill the constructor parameter '{p.Name}' of type {p.ParameterType.Name}. Use IClassFixture<{p.ParameterType.Name}> on the class.");
        }).ToArray();
        return ctor.Invoke(args);
    }

    sealed class OutputHelper : ITestOutputHelper
    {
        public void WriteLine(string message) => Console.WriteLine(message);
        public void WriteLine(string format, params object[] args) => Console.WriteLine(format, args);
    }

    // ---------------- NUnit ----------------
    static bool IsNunitClass(Type t) => Methods(t).Any(m =>
        m.GetCustomAttributes<NUnit.Framework.TestAttribute>().Any() || m.GetCustomAttributes<NUnit.Framework.TestCaseAttribute>().Any());

    static async Task<List<TestResult>> RunNunitClass(Type type, bool prefix)
    {
        var results = new List<TestResult>();
        object? instance;
        try { instance = Activator.CreateInstance(type); }
        catch (Exception ex) { results.Add(new TestResult(type.Name, "failed", "The fixture could not be created: " + Compiler.Describe(ex))); return results; }

        var methods = Methods(type).ToList();
        var setUps = methods.Where(m => m.GetCustomAttribute<NUnit.Framework.SetUpAttribute>() != null).ToList();
        var tearDowns = methods.Where(m => m.GetCustomAttribute<NUnit.Framework.TearDownAttribute>() != null).ToList();
        foreach (var m in methods.Where(m => m.GetCustomAttribute<NUnit.Framework.OneTimeSetUpAttribute>() != null))
            await Invoke(m, instance, null);

        foreach (var method in methods)
        {
            var cases = method.GetCustomAttributes<NUnit.Framework.TestCaseAttribute>().ToList();
            var isTest = method.GetCustomAttribute<NUnit.Framework.TestAttribute>() != null;
            if (!isTest && cases.Count == 0) continue;
            var baseName = (prefix ? type.Name + "." : "") + method.Name;
            var rows = cases.Count == 0
                ? new List<(object?[]? args, bool hasExpected, object? expected)> { (null, false, null) }
                : cases.Select(c => ((object?[]?)c.Arguments, c.HasExpectedResult, c.ExpectedResult)).ToList();
            foreach (var (args, hasExpected, expected) in rows)
            {
                var name = args == null ? baseName : $"{baseName}({string.Join(", ", args.Select(FormatArg))})";
                results.Add(await RunOne(name, async () =>
                {
                    foreach (var s in setUps) await Invoke(s, instance, null);
                    try
                    {
                        var actual = await Invoke(method, instance, args);
                        if (hasExpected && !Equals(Convert(expected, method.ReturnType), actual))
                            throw new Exception($"Expected: {FormatArg(expected)}\n  But was:  {FormatArg(actual)}");
                    }
                    finally
                    {
                        foreach (var t in tearDowns) await Invoke(t, instance, null);
                    }
                }));
                if (Jobs.Poisoned) return results;
            }
        }
        if (instance is IDisposable d) d.Dispose();
        return results;
    }

    // ---------------- shared ----------------
    static async Task<TestResult> RunOne(string name, Func<Task> body)
    {
        try
        {
            var task = Task.Run(body);
            var done = await Task.WhenAny(task, Task.Delay(TestTimeoutMs));
            if (done != task)
            {
                Jobs.Poisoned = true;
                return new TestResult(name, "failed", $"The test did not finish within {TestTimeoutMs / 1000} s (endless loop or a task that never completes?).");
            }
            await task;
            return new TestResult(name, "passed", null);
        }
        catch (Exception ex)
        {
            return new TestResult(name, "failed", Clean(ex));
        }
    }

    static string Clean(Exception ex)
    {
        while ((ex is TargetInvocationException || ex is AggregateException) && ex.InnerException != null) ex = ex.InnerException;
        if (ex is Xunit.Sdk.XunitException || ex is NUnit.Framework.AssertionException || ex.GetType().Name == "MockException")
        {
            var where = Compiler.Where(ex);
            return ex.Message.Trim() + (where != null ? $"\n   at {where}" : "");
        }
        return Compiler.Describe(ex);
    }

    static async Task<object?> Invoke(MethodInfo method, object? instance, object?[]? args)
    {
        var ps = method.GetParameters();
        object?[]? call = null;
        if (ps.Length > 0)
        {
            args ??= Array.Empty<object?>();
            if (args.Length != ps.Length)
                throw new InvalidOperationException($"{method.Name} has {ps.Length} parameter(s) but the test data has {args.Length} value(s).");
            call = ps.Select((p, i) => Convert(args[i], p.ParameterType)).ToArray();
        }
        var ret = method.Invoke(instance, call);
        if (ret is Task t)
        {
            await t;
            var resultProp = t.GetType().GetProperty("Result");
            return t.GetType().IsGenericType ? resultProp?.GetValue(t) : null;
        }
        if (ret is ValueTask vt) { await vt; return null; }
        return ret;
    }

    static object? Convert(object? value, Type target)
    {
        if (value == null) return null;
        var t = Nullable.GetUnderlyingType(target) ?? target;
        if (t.IsInstanceOfType(value)) return value;
        if (t.IsEnum) return value is string s ? Enum.Parse(t, s) : Enum.ToObject(t, value);
        if (t == typeof(decimal)) return System.Convert.ToDecimal(value, CultureInfo.InvariantCulture);
        if (t == typeof(DateTime) && value is string ds) return DateTime.Parse(ds, CultureInfo.InvariantCulture);
        if (value is IConvertible && typeof(IConvertible).IsAssignableFrom(t)) return System.Convert.ChangeType(value, t, CultureInfo.InvariantCulture);
        return value;
    }

    static string FormatArg(object? v) => v switch
    {
        null => "null",
        string s => "\"" + s + "\"",
        bool b => b ? "true" : "false",
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        _ => v.ToString() ?? "",
    };
}
