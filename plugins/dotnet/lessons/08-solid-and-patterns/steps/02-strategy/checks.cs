using Lab;
namespace LabChecks;

class HalfPrice : IDiscountStrategy
{
    public string Code => "HALF";
    public decimal Apply(decimal total) => total / 2;
}

public class Checks
{
    [Check("The three strategies have the right codes and maths")]
    public void Strategies()
    {
        Expect.Equal("NONE", new NoDiscount().Code, "NoDiscount.Code");
        Expect.Equal("PERCENT10", new PercentOff().Code, "PercentOff.Code");
        Expect.Equal("FLAT100", new FlatOff().Code, "FlatOff.Code");
        Expect.Equal(500m, new NoDiscount().Apply(500m), "NoDiscount.Apply(500)");
        Expect.Equal(450m, new PercentOff().Apply(500m), "PercentOff.Apply(500)");
        Expect.Equal(400m, new FlatOff().Apply(500m), "FlatOff.Apply(500)");
        Expect.Equal(0m, new FlatOff().Apply(60m), "FlatOff.Apply(60)", "Never below 0: Math.Max helps.");
    }

    [Check("Checkout picks the strategy by code, ignoring case")]
    public void Pick()
    {
        var c = new Checkout(new IDiscountStrategy[] { new NoDiscount(), new PercentOff(), new FlatOff() });
        Expect.Equal(900m, c.Total(1000m, "PERCENT10"), "Total(1000, \"PERCENT10\")");
        Expect.Equal(900m, c.Total(1000m, "percent10"), "Total(1000, \"percent10\")", "Compare codes without case: StringComparer.OrdinalIgnoreCase.");
        Expect.Equal(900m, c.Total(1000m, "flat100"), "Total(1000, \"flat100\")");
        Expect.Equal(1000m, c.Total(1000m, "None"), "Total(1000, \"None\")");
    }

    [Check("An unknown code throws ArgumentException")]
    public void Unknown()
    {
        var c = new Checkout(new IDiscountStrategy[] { new NoDiscount() });
        var ex = Expect.Throws<ArgumentException>(() => c.Total(100m, "XYZ"), "Total(100, \"XYZ\")");
        Expect.Equal("Unknown discount code: XYZ", ex.Message, "the message");
    }

    [Check("Open/closed: Checkout works with a strategy it has never seen")]
    public void Open()
    {
        var c = new Checkout(new IDiscountStrategy[] { new NoDiscount(), new HalfPrice() });
        Expect.Equal(50m, c.Total(100m, "half"), "Total(100, \"half\") with a new HalfPrice strategy", "Don't switch on the known codes: look the code up among the strategies you were given.");
    }
}
