// Top-level statements: these lines run first, like a Node script.
Console.WriteLine(Basics.Greet("Asha", 9));
Console.WriteLine(Basics.TotalWithGst(499.50m, 3));

public static class Basics
{
    public static string Greet(string name, int hour)
    {
        // TODO: "Good morning, {name}!" (< 12), "Good afternoon, {name}!" (< 18), else "Good evening, {name}!"
        return "";
    }

    public static decimal TotalWithGst(decimal price, int quantity)
    {
        // TODO: price * quantity + 18% GST, rounded to 2 decimals
        return 0m;
    }
}
