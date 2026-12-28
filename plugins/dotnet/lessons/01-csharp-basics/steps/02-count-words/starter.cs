Console.WriteLine(Words.CountLongWords(new[] { "C#", "dotnet", "React", "API" }, 5));
Console.WriteLine(Words.Initials("asha  rao"));

public static class Words
{
    public static int CountLongWords(string[] words, int minLength)
    {
        // TODO: how many words have Length >= minLength
        return 0;
    }

    public static string Initials(string fullName)
    {
        // TODO: "asha  rao" -> "AR"
        return "";
    }
}
