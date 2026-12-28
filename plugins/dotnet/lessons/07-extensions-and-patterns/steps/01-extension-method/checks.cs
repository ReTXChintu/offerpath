using System.Reflection;
using System.Runtime.CompilerServices;
using Lab;
namespace LabChecks;

public class Checks
{
    static string Slug(string text)
    {
        var m = typeof(StringExtensions).GetMethod("ToSlug", new[] { typeof(string) })
            ?? throw new CheckFailed("StringExtensions needs a method ToSlug(this string text).");
        try { return (string)m.Invoke(null, new object[] { text })!; }
        catch (TargetInvocationException e) when (e.InnerException != null) { throw e.InnerException; }
    }

    [Check("ToSlug is an extension method on string")]
    public void IsExtension()
    {
        var m = typeof(StringExtensions).GetMethod("ToSlug", new[] { typeof(string) });
        Expect.True(m != null && m.IsDefined(typeof(ExtensionAttribute)), "Put this before the parameter (this string text), so you can write \"text\".ToSlug().");
    }

    [Check("ToSlug lower-cases and joins words with one dash")]
    public void Slug1()
    {
        Expect.Equal("senior-net-developer", Slug("Senior .NET Developer!"), "\"Senior .NET Developer!\".ToSlug()");
        Expect.Equal("react-18", Slug("React---18"), "\"React---18\".ToSlug()", "A run of several non-letters becomes ONE dash.");
    }

    [Check("No dash at the start or the end")]
    public void Ends()
    {
        Expect.Equal("c-and-asp-net-core", Slug("  C# and ASP.NET Core  "), "\"  C# and ASP.NET Core  \".ToSlug()");
        Expect.Equal("", Slug("!!!"), "\"!!!\".ToSlug()");
    }
}
