var calculator = new ShippingCalculator(new IShippingStrategy[] { new Standard(), new Express(), new Pickup() });
Console.WriteLine(calculator.Quote("express", 2));

public interface IShippingStrategy
{
    string Method { get; }
    decimal Cost(decimal kg);
}

// TODO: the right Method and Cost in each strategy
public class Standard : IShippingStrategy
{
    public string Method => "";
    public decimal Cost(decimal kg) => 0;
}

public class Express : IShippingStrategy
{
    public string Method => "";
    public decimal Cost(decimal kg) => 0;
}

public class Pickup : IShippingStrategy
{
    public string Method => "";
    public decimal Cost(decimal kg) => 0;
}

public class ShippingCalculator
{
    public ShippingCalculator(IEnumerable<IShippingStrategy> strategies)
    {
        // TODO: keep the strategies by method (ignore case)
    }

    // TODO: the cost for method; unknown -> ArgumentException("Unknown shipping method: drone")
    public decimal Quote(string method, decimal kg) => 0;
}
