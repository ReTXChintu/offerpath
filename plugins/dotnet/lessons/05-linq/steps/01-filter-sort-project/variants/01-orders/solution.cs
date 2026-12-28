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
    public static List<string> PaidCustomers(IEnumerable<Order> orders) =>
        orders.Where(o => o.Paid)
              .OrderByDescending(o => o.Total)
              .Select(o => o.Customer)
              .ToList();

    public static Order? BiggestIn(IEnumerable<Order> orders, string city) =>
        orders.Where(o => o.City == city).MaxBy(o => o.Total);

    public static bool AnyOver(IEnumerable<Order> orders, decimal amount) =>
        orders.Any(o => o.Total > amount);
}
