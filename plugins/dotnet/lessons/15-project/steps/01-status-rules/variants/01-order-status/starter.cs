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
    // TODO: a tuple switch following the rules table
    public static bool CanMove(OrderStatus from, OrderStatus to) => true;
}
