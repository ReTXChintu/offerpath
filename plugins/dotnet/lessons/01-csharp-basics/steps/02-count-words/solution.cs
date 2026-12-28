Console.WriteLine(Words.CountLongWords(new[] { "C#", "dotnet", "React", "API" }, 5));
Console.WriteLine(Words.Initials("asha  rao"));

public static class Words
{
    public static int CountLongWords(string[] words, int minLength)
    {
        var count = 0;
        foreach (var word in words)
        {
            if (word.Length >= minLength) count++;
        }
        return count;
    }

    public static string Initials(string fullName)
    {
        var result = "";
        foreach (var part in fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            result += char.ToUpper(part[0]);
        return result;
    }
}
