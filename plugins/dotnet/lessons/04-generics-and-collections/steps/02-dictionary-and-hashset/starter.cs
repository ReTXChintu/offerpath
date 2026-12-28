foreach (var (word, count) in Text.WordCounts("C# is fun. C# is fast!"))
    Console.WriteLine($"{word}: {count}");
Console.WriteLine(string.Join(", ", Text.Unique(new[] { "React", "react", "C#" })));

public static class Text
{
    public static Dictionary<string, int> WordCounts(string text)
    {
        var counts = new Dictionary<string, int>();
        // TODO: lower-case words split on ' ' , . ! ? and counted
        return counts;
    }

    public static List<string> Unique(IEnumerable<string> items)
    {
        // TODO: keep the first of each, ignoring case, in order
        return items.ToList();
    }
}
