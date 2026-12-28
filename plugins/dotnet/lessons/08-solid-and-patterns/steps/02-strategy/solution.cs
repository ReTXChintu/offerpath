var checkout = new Checkout(new IDiscountStrategy[] { new NoDiscount(), new PercentOff(), new FlatOff() });
Console.WriteLine(checkout.Total(1000m, "percent10"));

public interface IDiscountStrategy
{
    string Code { get; }
    decimal Apply(decimal total);
}

public class NoDiscount : IDiscountStrategy
{
    public string Code => "NONE";
    public decimal Apply(decimal total) => total;
}

public class PercentOff : IDiscountStrategy
{
    public string Code => "PERCENT10";
    public decimal Apply(decimal total) => total * 0.9m;
}

public class FlatOff : IDiscountStrategy
{
    public string Code => "FLAT100";
    public decimal Apply(decimal total) => Math.Max(0m, total - 100m);
}

public class Checkout
{
    private readonly Dictionary<string, IDiscountStrategy> _byCode;

    public Checkout(IEnumerable<IDiscountStrategy> strategies)
    {
        _byCode = strategies.ToDictionary(s => s.Code, StringComparer.OrdinalIgnoreCase);
    }

    public decimal Total(decimal amount, string code) =>
        _byCode.TryGetValue(code, out var strategy)
            ? strategy.Apply(amount)
            : throw new ArgumentException($"Unknown discount code: {code}");
}
