Console.WriteLine(Patterns.Describe(42));
Console.WriteLine(Patterns.Describe(new Job("Dev", true)));
Console.WriteLine(Patterns.ShippingFee("IN", 499m));

public record Job(string Title, bool Remote);

public static class Patterns
{
    public static string Describe(object? value) => value switch
    {
        null => "nothing",
        int n when n < 0 => "negative number",
        0 => "zero",
        int => "number",
        string { Length: 0 } => "empty text",
        string s => $"text of {s.Length} chars",
        Job { Remote: true } => "remote job",
        Job => "office job",
        _ => "unknown",
    };

    public static decimal ShippingFee(string country, decimal orderTotal) => (country, orderTotal) switch
    {
        ("IN", >= 500m) => 0m,
        ("IN", _) => 40m,
        (_, >= 5000m) => 0m,
        _ => 250m,
    };
}
