var checkout = new Checkout(new IDiscountStrategy[] { new NoDiscount(), new PercentOff(), new FlatOff() });
Console.WriteLine(checkout.Total(1000m, "percent10"));

public interface IDiscountStrategy
{
    string Code { get; }
    decimal Apply(decimal total);
}

// TODO: the right Code and Apply in each strategy
public class NoDiscount : IDiscountStrategy
{
    public string Code => "";
    public decimal Apply(decimal total) => total;
}

public class PercentOff : IDiscountStrategy
{
    public string Code => "";
    public decimal Apply(decimal total) => total;
}

public class FlatOff : IDiscountStrategy
{
    public string Code => "";
    public decimal Apply(decimal total) => total;
}

public class Checkout
{
    public Checkout(IEnumerable<IDiscountStrategy> strategies)
    {
        // TODO: keep the strategies by code (ignore case)
    }

    // TODO: apply the strategy for code; unknown code -> ArgumentException("Unknown discount code: XYZ")
    public decimal Total(decimal amount, string code) => amount;
}
