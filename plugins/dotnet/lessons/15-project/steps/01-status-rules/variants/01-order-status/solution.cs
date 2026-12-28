Console.WriteLine(OrderRules.CanMove(OrderStatus.Paid, OrderStatus.Shipped));       // True
Console.WriteLine(OrderRules.CanMove(OrderStatus.Delivered, OrderStatus.Pending));  // False

public enum OrderStatus
{
    Pending,
    Paid,
    Shipped,
    Delivered,
    Cancelled,
}

public static class OrderRules
{
    public static bool CanMove(OrderStatus from, OrderStatus to) => (from, to) switch
    {
        _ when from == to => true,
        (OrderStatus.Pending, OrderStatus.Paid or OrderStatus.Cancelled) => true,
        (OrderStatus.Paid, OrderStatus.Shipped or OrderStatus.Cancelled) => true,
        (OrderStatus.Shipped, OrderStatus.Delivered) => true,
        _ => false,
    };
}
