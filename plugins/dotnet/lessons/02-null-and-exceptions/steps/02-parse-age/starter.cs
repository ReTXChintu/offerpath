Console.WriteLine(People.TryParseAge("29"));
Console.WriteLine(People.TryParseAge("abc"));

// TODO: create InvalidAgeException here (it derives from Exception and takes a message)

public static class People
{
    public static int ParseAge(string? input)
    {
        // TODO: "Age is required" / InvalidAgeException / ArgumentOutOfRangeException / the number
        return int.Parse(input!);
    }

    public static int? TryParseAge(string? input)
    {
        // TODO: return null when ParseAge throws ArgumentException (any subclass) or InvalidAgeException
        return ParseAge(input);
    }
}
