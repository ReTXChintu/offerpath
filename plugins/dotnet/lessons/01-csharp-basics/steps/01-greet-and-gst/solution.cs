// Top-level statements: these lines run first, like a Node script.
Console.WriteLine(Basics.Greet("Asha", 9));
Console.WriteLine(Basics.TotalWithGst(499.50m, 3));

public static class Basics
{
    public static string Greet(string name, int hour)
    {
        if (hour < 12) return $"Good morning, {name}!";
        if (hour < 18) return $"Good afternoon, {name}!";
        return $"Good evening, {name}!";
    }

    public static decimal TotalWithGst(decimal price, int quantity) =>
        Math.Round(price * quantity * 1.18m, 2);
}
