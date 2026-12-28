using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.Http.Headers;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Mvc.ApplicationParts;
using Microsoft.AspNetCore.TestHost;

namespace Lab;

/// <summary>
/// Runs the learner's Program.cs (top-level statements) the same way WebApplicationFactory does:
/// it listens for the "HostBuilding"/"HostBuilt" events, swaps Kestrel for an in-memory TestServer,
/// lets the program reach app.Run(), and gives back an HttpClient. No ports are opened.
/// </summary>
public static class LabHost
{
    static readonly ConcurrentDictionary<int, Session> Sessions = new();
    public static string WorkRoot { get; set; } = Environment.GetEnvironmentVariable("LAB_WORK_DIR") ?? Path.Combine(AppContext.BaseDirectory, "work");

    public static void Init() => DiagnosticListener.AllListeners.Subscribe(new AllListenersObserver());

    public static async Task<LabApp> StartAsync(Assembly asm, Action<IWebHostBuilder>? configureWeb = null, IDictionary<string, string>? contentFiles = null, string? environment = null, int timeoutMs = 8000)
    {
        var entry = asm.EntryPoint ?? throw new LabException(
            "Your code has no Program entry point. Keep the top-level statements: var builder = WebApplication.CreateBuilder(args); ... app.Run();");

        var root = Path.Combine(WorkRoot, Guid.NewGuid().ToString("N")[..12]);
        Directory.CreateDirectory(root);
        foreach (var (name, text) in contentFiles ?? Jobs.Current?.ContentFiles ?? new Dictionary<string, string>())
            if (!name.EndsWith(".cs")) File.WriteAllText(Path.Combine(root, Path.GetFileName(name)), text);

        var session = new Session(asm, configureWeb);
        var args = new[]
        {
            $"--applicationName={asm.GetName().Name}",
            $"--contentRoot={root}",
            $"--environment={environment ?? Jobs.Current?.Environment ?? "Development"}",
        };
        var entryDone = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            Sessions[Environment.CurrentManagedThreadId] = session;
            try
            {
                var ret = entry.Invoke(null, entry.GetParameters().Length == 0 ? null : new object[] { args });
                if (ret is Task t) t.GetAwaiter().GetResult();
                entryDone.TrySetResult();
            }
            catch (Exception ex) { entryDone.TrySetException(ex is TargetInvocationException { InnerException: { } inner } ? inner : ex); }
            finally { Sessions.TryRemove(Environment.CurrentManagedThreadId, out _); }
        }) { IsBackground = true, Name = "learner-program" };
        thread.Start();

        var deadline = Task.Delay(timeoutMs);
        var first = await Task.WhenAny(session.Started.Task, entryDone.Task, deadline);
        if (first == deadline)
        {
            Jobs.Poisoned = !session.Built.Task.IsCompleted; // stuck before Build(): an endless loop?
            throw new LabException(session.Built.Task.IsCompleted
                ? "The app was built but did not start in time. Is app.Run() called at the end of Program.cs?"
                : $"Your Program did not reach builder.Build() within {timeoutMs / 1000} s. Is there an endless loop?");
        }
        if (first == entryDone.Task && !session.Started.Task.IsCompleted)
        {
            if (entryDone.Task.IsFaulted)
            {
                var ex = entryDone.Task.Exception!.InnerException!;
                throw new LabException("Your Program.cs threw an error while starting: " + Compiler.Describe(ex), ex);
            }
            throw new LabException("Your Program.cs ended without starting the app. Add app.Run(); as the last line.");
        }
        var host = await session.Built.Task;
        var server = host.Services.GetRequiredService<IServer>() as TestServer
            ?? throw new LabException("Could not attach the in-memory test server.");
        return new LabApp(host, server, session.Logs, entryDone.Task, root);
    }


    sealed class AllListenersObserver : IObserver<DiagnosticListener>
    {
        public void OnNext(DiagnosticListener listener)
        {
            if (listener.Name == "Microsoft.Extensions.Hosting") listener.Subscribe(new HostEventsObserver());
        }
        public void OnCompleted() { }
        public void OnError(Exception error) { }
    }

    sealed class HostEventsObserver : IObserver<KeyValuePair<string, object?>>
    {
        public void OnNext(KeyValuePair<string, object?> kv)
        {
            if (!Sessions.TryGetValue(Environment.CurrentManagedThreadId, out var s)) return;
            if (kv.Key == "HostBuilding" && kv.Value is IHostBuilder hb) s.OnBuilding(hb);
            else if (kv.Key == "HostBuilt" && kv.Value is IHost host) s.OnBuilt(host);
        }
        public void OnCompleted() { }
        public void OnError(Exception error) { }
    }

    sealed class Session(Assembly asm, Action<IWebHostBuilder>? configureWeb)
    {
        public readonly TaskCompletionSource<IHost> Built = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Started = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly LogSink Logs = new();

        public void OnBuilding(IHostBuilder hb)
        {
            if (configureWeb != null) hb.ConfigureWebHost(configureWeb);
            hb.ConfigureLogging(l =>
            {
                l.ClearProviders();
                l.AddProvider(new CaptureLoggerProvider(Logs));
            });
            hb.ConfigureServices(services =>
            {
                services.AddSingleton<IHostLifetime, NoopLifetime>();
                services.AddSingleton<IServer>(sp => new TestServer(sp));
                // Make sure controllers in the learner's in-memory assembly are found.
                var apm = services.LastOrDefault(d => d.ServiceType == typeof(ApplicationPartManager))?.ImplementationInstance as ApplicationPartManager;
                if (apm != null && !apm.ApplicationParts.OfType<AssemblyPart>().Any(p => p.Assembly == asm))
                    apm.ApplicationParts.Add(new AssemblyPart(asm));
            });
        }

        public void OnBuilt(IHost host)
        {
            Built.TrySetResult(host);
            var lifetime = host.Services.GetRequiredService<IHostApplicationLifetime>();
            lifetime.ApplicationStarted.Register(() => Started.TrySetResult());
        }
    }

    sealed class NoopLifetime : IHostLifetime
    {
        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
        public Task WaitForStartAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}

public sealed class LabException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>A running copy of the learner's API with an in-memory HttpClient.</summary>
public sealed class LabApp : IAsyncDisposable, IDisposable
{
    readonly Task entryTask;
    readonly string root;
    public IHost Host { get; }
    public TestServer Server { get; }
    public HttpClient Client { get; }
    public LogSink Logs { get; }
    public IServiceProvider Services => Host.Services;

    internal LabApp(IHost host, TestServer server, LogSink logs, Task entryTask, string root)
    {
        Host = host; Server = server; Logs = logs; this.entryTask = entryTask; this.root = root;
        Client = server.CreateClient();
        Client.Timeout = TimeSpan.FromSeconds(6);
    }

    public Task<LabResponse> Get(string path, Dictionary<string, string>? headers = null) => Send("GET", path, null, headers);
    public Task<LabResponse> Delete(string path, Dictionary<string, string>? headers = null) => Send("DELETE", path, null, headers);
    public Task<LabResponse> Post(string path, object? body = null, Dictionary<string, string>? headers = null) => Send("POST", path, body, headers);
    public Task<LabResponse> Put(string path, object? body = null, Dictionary<string, string>? headers = null) => Send("PUT", path, body, headers);
    public Task<LabResponse> Patch(string path, object? body = null, Dictionary<string, string>? headers = null) => Send("PATCH", path, body, headers);

    public async Task<LabResponse> Send(string method, string path, object? body = null, Dictionary<string, string>? headers = null)
    {
        var req = new HttpRequestMessage(new HttpMethod(method), path);
        if (body is string s) req.Content = new StringContent(s, Encoding.UTF8, "application/json");
        else if (body != null) req.Content = new StringContent(JsonSerializer.Serialize(body, Json.Options), Encoding.UTF8, "application/json");
        foreach (var (k, v) in headers ?? new Dictionary<string, string>())
        {
            if (k.Equals("Content-Type", StringComparison.OrdinalIgnoreCase))
            {
                if (req.Content != null) req.Content.Headers.ContentType = MediaTypeHeaderValue.Parse(v);
            }
            else req.Headers.TryAddWithoutValidation(k, v);
        }
        return await Send(req);
    }

    public async Task<LabResponse> Send(HttpRequestMessage req)
    {
        var shownPath = req.RequestUri == null ? "" : req.RequestUri.IsAbsoluteUri ? req.RequestUri.PathAndQuery : req.RequestUri.ToString();
        HttpResponseMessage res;
        try
        {
            res = await Client.SendAsync(req);
        }
        catch (TaskCanceledException)
        {
            throw new LabException($"{req.Method} {shownPath} did not answer within 6 seconds. Does every path send a response?");
        }
        catch (Exception ex) when (ex is not LabException)
        {
            // TestServer re-throws exceptions that no middleware handled.
            throw new LabException($"{req.Method} {shownPath} crashed with an unhandled exception: {Compiler.Describe(ex)}", ex);
        }
        var text = await res.Content.ReadAsStringAsync();
        return new LabResponse(req.Method.Method, shownPath, res, text);
    }

    public async ValueTask DisposeAsync()
    {
        try { Host.Services.GetRequiredService<IHostApplicationLifetime>().StopApplication(); } catch { }
        await Task.WhenAny(entryTask, Task.Delay(3000));
        try { if (Host is IAsyncDisposable ad) await ad.DisposeAsync(); else Host.Dispose(); } catch { }
        try { Directory.Delete(root, true); } catch { }
    }

    public void Dispose() => DisposeAsync().AsTask().GetAwaiter().GetResult();
}

public sealed class LabResponse
{
    JsonNode? json;
    bool parsed;
    public string Method { get; }
    public string Path { get; }
    public HttpResponseMessage Raw { get; }
    public int Status => (int)Raw.StatusCode;
    public string Text { get; }
    public string? ContentType => Raw.Content.Headers.ContentType?.MediaType;

    public LabResponse(string method, string path, HttpResponseMessage raw, string text) { Method = method; Path = path; Raw = raw; Text = text; }

    /// <summary>The body as JSON, or null when it is not JSON.</summary>
    public JsonNode? Json
    {
        get
        {
            if (!parsed)
            {
                parsed = true;
                try { json = string.IsNullOrWhiteSpace(Text) ? null : JsonNode.Parse(Text); } catch { json = null; }
            }
            return json;
        }
    }

    public string? Header(string name)
    {
        if (Raw.Headers.TryGetValues(name, out var v)) return string.Join(", ", v);
        if (Raw.Content.Headers.TryGetValues(name, out var c)) return string.Join(", ", c);
        return null;
    }

    public string Short(int max = 300) => Text.Length > max ? Text[..max] + "…" : Text;
    public override string ToString() => $"{Method} {Path} → {Status}";
}

public sealed record LogEntry(LogLevel Level, string Category, string Message, Exception? Exception, IReadOnlyList<KeyValuePair<string, object?>> State);

public sealed class LogSink
{
    readonly ConcurrentQueue<LogEntry> entries = new();
    public void Add(LogEntry e) => entries.Enqueue(e);
    public IReadOnlyList<LogEntry> All => entries.ToList();
    /// <summary>Logs from the learner's own code, plus warnings and errors from the framework.</summary>
    public IEnumerable<LogEntry> Interesting => entries.Where(e => !e.Category.StartsWith("Microsoft.") && !e.Category.StartsWith("System.") || e.Level >= LogLevel.Warning);
}

sealed class CaptureLoggerProvider(LogSink sink) : ILoggerProvider
{
    public ILogger CreateLogger(string categoryName) => new CaptureLogger(categoryName, sink);
    public void Dispose() { }

    sealed class CaptureLogger(string category, LogSink sink) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            var kv = state as IReadOnlyList<KeyValuePair<string, object?>> ?? Array.Empty<KeyValuePair<string, object?>>();
            sink.Add(new LogEntry(logLevel, category, formatter(state, exception), exception, kv.ToList()));
        }
    }
}
