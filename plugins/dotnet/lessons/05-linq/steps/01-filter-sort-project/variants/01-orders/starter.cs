var orders = new List<Order>
{
    new("Asha", "Pune", 1200m, true),
    new("Ravi", "Delhi", 300m, false),
    new("Meera", "Pune", 2500m, true),
};
Console.WriteLine(string.Join(", ", OrderQueries.PaidCustomers(orders)));

public record Order(string Customer, string City, decimal Total, bool Paid);

public static class OrderQueries
{
    // TODO: customers of paid orders, biggest total first
    public static List<string> PaidCustomers(IEnumerable<Order> orders) => new();

    // TODO: the biggest order in the city, or null
    public static Order? BiggestIn(IEnumerable<Order> orders, string city) => null;

    // TODO: is any total above amount?
    public static bool AnyOver(IEnumerable<Order> orders, decimal amount) => false;
}
