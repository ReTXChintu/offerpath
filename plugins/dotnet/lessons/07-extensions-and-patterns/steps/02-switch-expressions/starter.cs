Console.WriteLine(Patterns.Describe(42));
Console.WriteLine(Patterns.Describe(new Job("Dev", true)));
Console.WriteLine(Patterns.ShippingFee("IN", 499m));

public record Job(string Title, bool Remote);

public static class Patterns
{
    // TODO: one switch expression (see the task)
    public static string Describe(object? value) => value switch
    {
        null => "nothing",
        _ => "unknown",
    };

    // TODO: a tuple switch on (country, orderTotal)
    public static decimal ShippingFee(string country, decimal orderTotal) => 250m;
}
