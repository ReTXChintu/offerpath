// LabRunner: a long-running process. Node sends one JSON job per line on stdin;
// the runner compiles the learner's C# in memory (Roslyn), runs it or the hidden
// checks, and answers with one line: "@@LAB@@" + JSON on stdout.
using System.Text.Json;
using Lab;

Environment.SetEnvironmentVariable("DOTNET_hostBuilder__reloadConfigOnChange", "false");
Environment.SetEnvironmentVariable("ASPNETCORE_hostBuilder__reloadConfigOnChange", "false");

var protocol = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true };
var input = new StreamReader(Console.OpenStandardInput());
Console.SetIn(new StringReader(string.Empty)); // learner code must never read our protocol input
Console.SetOut(TextWriter.Null);

LabHost.Init();
var sw = System.Diagnostics.Stopwatch.StartNew();
await Jobs.WarmupAsync();
Send(new { ready = true, warmupMs = sw.ElapsedMilliseconds, pid = Environment.ProcessId });

string? line;
while ((line = await input.ReadLineAsync()) != null)
{
    if (string.IsNullOrWhiteSpace(line)) continue;
    JobRequest? req = null;
    object result;
    try
    {
        req = JsonSerializer.Deserialize<JobRequest>(line, Json.Options) ?? throw new InvalidOperationException("Empty job");
        result = await Jobs.HandleAsync(req);
    }
    catch (Exception ex)
    {
        result = new { ok = false, error = "Runner error: " + ex.Message };
    }
    Send(new { id = req?.Id, result, poisoned = Jobs.Poisoned });
    if (Jobs.Poisoned) Environment.Exit(3); // a learner thread is stuck; Node starts a fresh runner
}

void Send(object o)
{
    string text;
    try { text = JsonSerializer.Serialize(o, Json.Options); }
    catch (Exception ex)
    {
        Console.Error.WriteLine(ex);
        text = JsonSerializer.Serialize(new { id = (o.GetType().GetProperty("id")?.GetValue(o)), result = new { result = new { ok = false, error = "Runner could not send the result: " + ex.Message }, durationMs = 0 }, poisoned = Jobs.Poisoned }, Json.Options);
    }
    protocol.WriteLine("@@LAB@@" + text);
}
