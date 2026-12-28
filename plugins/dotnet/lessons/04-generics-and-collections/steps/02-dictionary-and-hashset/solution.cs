foreach (var (word, count) in Text.WordCounts("C# is fun. C# is fast!"))
    Console.WriteLine($"{word}: {count}");
Console.WriteLine(string.Join(", ", Text.Unique(new[] { "React", "react", "C#" })));

public static class Text
{
    public static Dictionary<string, int> WordCounts(string text)
    {
        var counts = new Dictionary<string, int>();
        var words = text.ToLowerInvariant().Split(new[] { ' ', ',', '.', '!', '?' }, StringSplitOptions.RemoveEmptyEntries);
        foreach (var word in words)
            counts[word] = counts.GetValueOrDefault(word) + 1;
        return counts;
    }

    public static List<string> Unique(IEnumerable<string> items)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<string>();
        foreach (var item in items)
            if (seen.Add(item)) result.Add(item);
        return result;
    }
}
