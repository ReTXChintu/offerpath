using Lab;
namespace LabChecks;

public class Checks
{
    [Check("WordCounts counts lower-case words")]
    public void Words()
    {
        var c = Text.WordCounts("C# is fun. C# is fast! Fun, fun?");
        Expect.Equal(2, c.GetValueOrDefault("c#"), "the count of \"c#\"");
        Expect.Equal(3, c.GetValueOrDefault("fun"), "the count of \"fun\" (fun., Fun, and fun?)", "Lower-case the text and split on , . ! ? too.");
        Expect.Equal(1, c.GetValueOrDefault("fast"), "the count of \"fast\"");
        Expect.Equal(4, c.Count, "the number of different words");
    }

    [Check("WordCounts ignores empty parts")]
    public void Empty() => Expect.Equal(0, Text.WordCounts("  ,  ").Count, "WordCounts(\"  ,  \").Count", "Use StringSplitOptions.RemoveEmptyEntries.");

    [Check("Unique keeps the first of each item, ignoring case")]
    public void Unique()
    {
        Expect.Seq(new[] { "React", "C#" }, Text.Unique(new[] { "React", "react", "C#", "REACT", "c#" }), "Unique([React, react, C#, REACT, c#])");
        Expect.Seq(Array.Empty<string>(), Text.Unique(Array.Empty<string>()), "Unique([])");
    }
}
