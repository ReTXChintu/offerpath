using Lab;
namespace LabChecks;

public class Checks
{
    [Check("CountLongWords counts words with at least minLength characters")]
    public void Count()
    {
        Expect.Equal(2, Words.CountLongWords(new[] { "C#", "dotnet", "React", "API" }, 5), "CountLongWords([C#, dotnet, React, API], 5)", "A word of exactly minLength characters counts too: use >=.");
        Expect.Equal(0, Words.CountLongWords(Array.Empty<string>(), 1), "CountLongWords([], 1)");
        Expect.Equal(3, Words.CountLongWords(new[] { "a", "bb", "ccc" }, 1), "CountLongWords([a, bb, ccc], 1)");
    }

    [Check("Initials takes the first letter of each word, upper-case")]
    public void Initials()
    {
        Expect.Equal("AR", Words.Initials("asha rao"), "Initials(\"asha rao\")");
        Expect.Equal("AR", Words.Initials("  asha   rao "), "Initials(\"  asha   rao \")", "Remove the empty parts that extra spaces make (StringSplitOptions.RemoveEmptyEntries).");
        Expect.Equal("RKS", Words.Initials("Ravi kumar Singh"), "Initials(\"Ravi kumar Singh\")");
    }
}
