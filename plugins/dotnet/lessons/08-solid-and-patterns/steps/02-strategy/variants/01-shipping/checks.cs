using Lab;
namespace LabChecks;

class Drone : IShippingStrategy
{
    public string Method => "DRONE";
    public decimal Cost(decimal kg) => 999;
}

public class Checks
{
    [Check("The three strategies have the right methods and costs")]
    public void Strategies()
    {
        Expect.Equal("STANDARD", new Standard().Method, "Standard.Method");
        Expect.Equal("EXPRESS", new Express().Method, "Express.Method");
        Expect.Equal("PICKUP", new Pickup().Method, "Pickup.Method");
        Expect.Equal(70m, new Standard().Cost(2m), "Standard.Cost(2)");
        Expect.Equal(140m, new Express().Cost(2m), "Express.Cost(2)");
        Expect.Equal(0m, new Pickup().Cost(50m), "Pickup.Cost(50)");
    }

    [Check("Quote picks the strategy by method, ignoring case")]
    public void Pick()
    {
        var c = new ShippingCalculator(new IShippingStrategy[] { new Standard(), new Express(), new Pickup() });
        Expect.Equal(140m, c.Quote("express", 2m), "Quote(\"express\", 2)", "Compare methods without case: StringComparer.OrdinalIgnoreCase.");
        Expect.Equal(60m, c.Quote("Standard", 1m), "Quote(\"Standard\", 1)");
    }

    [Check("An unknown method throws ArgumentException")]
    public void Unknown()
    {
        var c = new ShippingCalculator(new IShippingStrategy[] { new Pickup() });
        var ex = Expect.Throws<ArgumentException>(() => c.Quote("drone", 1m), "Quote(\"drone\", 1)");
        Expect.Equal("Unknown shipping method: drone", ex.Message, "the message");
    }

    [Check("Open/closed: it works with a strategy it has never seen")]
    public void Open()
    {
        var c = new ShippingCalculator(new IShippingStrategy[] { new Pickup(), new Drone() });
        Expect.Equal(999m, c.Quote("drone", 1m), "Quote(\"drone\", 1) with a new Drone strategy");
    }
}
