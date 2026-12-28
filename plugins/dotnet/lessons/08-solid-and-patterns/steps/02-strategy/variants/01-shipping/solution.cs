var calculator = new ShippingCalculator(new IShippingStrategy[] { new Standard(), new Express(), new Pickup() });
Console.WriteLine(calculator.Quote("express", 2));

public interface IShippingStrategy
{
    string Method { get; }
    decimal Cost(decimal kg);
}

public class Standard : IShippingStrategy
{
    public string Method => "STANDARD";
    public decimal Cost(decimal kg) => 50 + 10 * kg;
}

public class Express : IShippingStrategy
{
    public string Method => "EXPRESS";
    public decimal Cost(decimal kg) => 100 + 20 * kg;
}

public class Pickup : IShippingStrategy
{
    public string Method => "PICKUP";
    public decimal Cost(decimal kg) => 0;
}

public class ShippingCalculator(IEnumerable<IShippingStrategy> strategies)
{
    private readonly Dictionary<string, IShippingStrategy> _byMethod =
        strategies.ToDictionary(s => s.Method, StringComparer.OrdinalIgnoreCase);

    public decimal Quote(string method, decimal kg) =>
        _byMethod.TryGetValue(method, out var strategy)
            ? strategy.Cost(kg)
            : throw new ArgumentException($"Unknown shipping method: {method}");
}
