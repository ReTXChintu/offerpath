using Lab;
namespace LabChecks;

public class Checks
{
    static List<Order> Data() =>
    [
        new("A", "Pune", 100m, true),
        new("B", "Pune", 300m, false),
        new("C", "Delhi", 200m, true),
        new("D", "Delhi", 400m, true),
    ];

    [Check("PaidCustomers: paid orders, biggest total first")]
    public void Paid() => Expect.Seq(new[] { "D", "C", "A" }, OrderQueries.PaidCustomers(Data()), "PaidCustomers", "Filter on Paid, then OrderByDescending on Total, then Select the Customer.");

    [Check("BiggestIn returns the biggest order in a city, or null")]
    public void Biggest()
    {
        Expect.Equal("B", OrderQueries.BiggestIn(Data(), "Pune")?.Customer, "BiggestIn(\"Pune\").Customer");
        Expect.Equal<Order?>(null, OrderQueries.BiggestIn(Data(), "Agra"), "BiggestIn(\"Agra\")");
    }

    [Check("AnyOver checks for at least one")]
    public void Any()
    {
        Expect.Equal(true, OrderQueries.AnyOver(Data(), 399m), "AnyOver(399)");
        Expect.Equal(false, OrderQueries.AnyOver(Data(), 400m), "AnyOver(400) (above, not equal)");
        Expect.Equal(false, OrderQueries.AnyOver(new List<Order>(), 0m), "AnyOver on an empty list");
    }
}
