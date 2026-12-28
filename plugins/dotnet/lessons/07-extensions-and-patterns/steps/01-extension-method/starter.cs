using System.Text.RegularExpressions;

Console.WriteLine(StringExtensions.ToSlug("Senior .NET Developer!"));

public static class StringExtensions
{
    // TODO: make this an extension method on string, and build the slug
    public static string ToSlug(string text) => text;
}
