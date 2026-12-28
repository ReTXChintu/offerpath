using System.Text.RegularExpressions;

Console.WriteLine("Senior .NET Developer!".ToSlug());

public static class StringExtensions
{
    public static string ToSlug(this string text) =>
        Regex.Replace(text.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
}
