Console.WriteLine(People.TryParseAge("29"));
Console.WriteLine(People.TryParseAge("abc"));

public class InvalidAgeException : Exception
{
    public InvalidAgeException(string message) : base(message) { }
}

public static class People
{
    public static int ParseAge(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) throw new ArgumentException("Age is required");
        if (!int.TryParse(input, out var age)) throw new InvalidAgeException($"'{input}' is not a number");
        if (age < 0 || age > 150) throw new ArgumentOutOfRangeException(nameof(input), "Age must be 0 to 150");
        return age;
    }

    public static int? TryParseAge(string? input)
    {
        try
        {
            return ParseAge(input);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidAgeException)
        {
            return null;
        }
    }
}
