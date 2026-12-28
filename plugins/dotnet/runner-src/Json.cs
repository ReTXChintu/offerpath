using System.Text.Json;
using System.Text.Json.Serialization;

namespace Lab;

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
}

public sealed class JobRequest
{
    public string? Id { get; set; }
    public string Action { get; set; } = "check";      // run | check
    public string Kind { get; set; } = "code";         // code | web | tests
    public Dictionary<string, string> Files { get; set; } = new();     // the learner's files
    public Dictionary<string, string> Checks { get; set; } = new();    // hidden checks (check only)
    public Dictionary<string, string> Sources { get; set; } = new();   // code under test (tests lessons)
    public List<MutantRequest> Mutants { get; set; } = new();
    public List<DemoRequest> Demo { get; set; } = new();
    public string? Environment { get; set; }
    public int TimeoutMs { get; set; } = 8000;
}

public sealed class MutantRequest
{
    public string Id { get; set; } = "";
    public string Message { get; set; } = "";
    public Dictionary<string, string> Sources { get; set; } = new();
}

public sealed class DemoRequest
{
    public string Method { get; set; } = "GET";
    public string Path { get; set; } = "/";
    public string? Body { get; set; }
    public Dictionary<string, string>? Headers { get; set; }
}
