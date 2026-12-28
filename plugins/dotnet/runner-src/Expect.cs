using System.Collections;
using System.Reflection;
using System.Text.Json.Nodes;

namespace Lab;

/// <summary>Marks a hidden check. The text is what the learner sees.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class CheckAttribute(string name) : Attribute
{
    public string Name { get; } = name;
}

/// <summary>A failed check. The message is shown to the learner as is; Expected and Got (when set) show as "expected … got …".</summary>
public sealed class CheckFailed(string message, string? expected = null, string? got = null) : Exception(message)
{
    public string? Expected { get; } = expected;
    public string? Got { get; } = got;
}

/// <summary>Friendly assertions for hidden checks: "what: expected X, got Y".</summary>
public static class Expect
{
    public static void True(bool condition, string message)
    {
        if (!condition) throw new CheckFailed(message);
    }

    public static void Fail(string message) => throw new CheckFailed(message);

    public static void Equal<T>(T expected, T actual, string what, string? hint = null)
    {
        if (!EqualityComparer<T>.Default.Equals(expected, actual))
            throw new CheckFailed($"{what}: expected {Show(expected)}, got {Show(actual)}." + (hint != null ? " " + hint : ""), Show(expected), Show(actual));
    }

    public static void Close(double expected, double actual, string what, double tolerance = 0.001)
    {
        if (Math.Abs(expected - actual) > tolerance)
            throw new CheckFailed($"{what}: expected {Show(expected)}, got {Show(actual)}.", Show(expected), Show(actual));
    }

    public static void Seq<T>(IEnumerable<T> expected, IEnumerable<T>? actual, string what, string? hint = null)
    {
        var e = expected.ToList();
        var a = actual?.ToList();
        if (a == null || !e.SequenceEqual(a))
            throw new CheckFailed($"{what}: expected {Show(e)}, got {Show(a)}." + (hint != null ? " " + hint : ""), Show(e), Show(a));
    }

    public static void Contains(string? text, string part, string what)
    {
        if (text == null || !text.Contains(part, StringComparison.OrdinalIgnoreCase))
            throw new CheckFailed($"{what}: expected it to contain {Show(part)}, got {Show(Cut(text))}.");
    }

    public static TEx Throws<TEx>(Action action, string what) where TEx : Exception
    {
        try { action(); }
        catch (TEx ex) { return ex; }
        catch (Exception ex) { throw new CheckFailed($"{what}: expected {typeof(TEx).Name}, but got {ex.GetType().Name}: {ex.Message}"); }
        throw new CheckFailed($"{what}: expected {typeof(TEx).Name} to be thrown, but nothing was thrown.");
    }

    public static async Task<TEx> ThrowsAsync<TEx>(Func<Task> action, string what) where TEx : Exception
    {
        try { await action(); }
        catch (TEx ex) { return ex; }
        catch (Exception ex) { throw new CheckFailed($"{what}: expected {typeof(TEx).Name}, but got {ex.GetType().Name}: {ex.Message}"); }
        throw new CheckFailed($"{what}: expected {typeof(TEx).Name} to be thrown, but nothing was thrown.");
    }

    public static void Status(LabResponse res, int expected, string? hint = null)
    {
        if (res.Status != expected)
            throw new CheckFailed($"{res.Method} {res.Path}: expected status {expected} {Reason(expected)}, got {res.Status} {Reason(res.Status)}."
                + (string.IsNullOrWhiteSpace(res.Text) ? "" : $" Body: {res.Short(260)}")
                + (hint != null ? "\n" + hint : ""), $"{expected} {Reason(expected)}".Trim(), $"{res.Status} {Reason(res.Status)}".Trim());
    }

    public static JsonNode Json(LabResponse res, string? hint = null)
    {
        return res.Json ?? throw new CheckFailed($"{res.Method} {res.Path}: expected a JSON body, got {(string.IsNullOrEmpty(res.Text) ? "an empty body" : Show(res.Short(200)))}." + (hint != null ? " " + hint : ""));
    }

    public static JsonArray JsonArray(LabResponse res, string? hint = null)
    {
        var node = Json(res, hint);
        return node as JsonArray ?? throw new CheckFailed($"{res.Method} {res.Path}: expected a JSON array [...], got {res.Short(200)}." + (hint != null ? " " + hint : ""));
    }

    /// <summary>Reads a property as text ("abc" for strings, 12 for numbers), or null.</summary>
    public static string? Str(JsonNode? node, string prop)
    {
        var v = node?[prop];
        return v is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : v?.ToJsonString();
    }

    public static string Reason(int code) => code switch
    {
        200 => "OK", 201 => "Created", 202 => "Accepted", 204 => "No Content",
        301 => "Moved Permanently", 302 => "Found", 304 => "Not Modified",
        400 => "Bad Request", 401 => "Unauthorized", 403 => "Forbidden", 404 => "Not Found", 405 => "Method Not Allowed",
        409 => "Conflict", 415 => "Unsupported Media Type", 422 => "Unprocessable Entity", 429 => "Too Many Requests",
        500 => "Internal Server Error", 502 => "Bad Gateway", 503 => "Service Unavailable",
        _ => "",
    };

    public static string Show(object? v) => v switch
    {
        null => "null",
        string s => "\"" + s + "\"",
        bool b => b ? "true" : "false",
        decimal m => m.ToString(System.Globalization.CultureInfo.InvariantCulture),
        double d => d.ToString(System.Globalization.CultureInfo.InvariantCulture),
        JsonNode n => n.ToJsonString(),
        IDictionary d => "{ " + string.Join(", ", d.Keys.Cast<object>().Select(k => $"{Show(k)}: {Show(d[k])}")) + " }",
        IEnumerable e => "[" + string.Join(", ", e.Cast<object?>().Take(20).Select(Show)) + "]",
        _ => v.ToString() ?? "",
    };

    static string? Cut(string? s) => s == null ? null : s.Length > 200 ? s[..200] + "…" : s;
}

/// <summary>Helpers the hidden checks use to reach the learner's code.</summary>
public static class LabCode
{
    public static Assembly Assembly => Jobs.Current?.Assembly ?? throw new InvalidOperationException("No job");

    /// <summary>Starts the learner's Program.cs on an in-memory server.</summary>
    public static Task<LabApp> StartApp(Action<IWebHostBuilder>? configure = null, string? environment = null) => LabHost.StartAsync(Assembly, configure, environment: environment);

    /// <summary>Text the learner's code wrote with Console.WriteLine so far.</summary>
    public static string ConsoleText => Jobs.Current?.Console.ToString() ?? "";

    public static Type Type(string name)
    {
        var t = Assembly.GetTypes().FirstOrDefault(x => x.Name == name || x.FullName == name);
        return t ?? throw new CheckFailed($"Could not find a type named {name} in your code. Keep the name from the task.");
    }

    /// <summary>Runs the learner's top-level code (or Main) and returns what it printed.</summary>
    public static string RunMain()
    {
        var entry = Assembly.EntryPoint ?? throw new CheckFailed("Your code has no top-level statements to run.");
        var before = ConsoleText.Length;
        var ret = entry.Invoke(null, entry.GetParameters().Length == 0 ? null : new object[] { Array.Empty<string>() });
        if (ret is Task t) t.GetAwaiter().GetResult();
        return ConsoleText[before..];
    }
}
