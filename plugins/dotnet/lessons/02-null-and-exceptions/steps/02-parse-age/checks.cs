using Lab;
namespace LabChecks;

public class Checks
{
    [Check("ParseAge returns the number for valid input")]
    public void Valid()
    {
        Expect.Equal(29, People.ParseAge("29"), "ParseAge(\"29\")");
        Expect.Equal(0, People.ParseAge("0"), "ParseAge(\"0\")");
        Expect.Equal(150, People.ParseAge("150"), "ParseAge(\"150\")");
    }

    [Check("An empty age throws ArgumentException(\"Age is required\")")]
    public void Empty()
    {
        var a = Expect.Throws<ArgumentException>(() => People.ParseAge("  "), "ParseAge(\"  \")");
        Expect.Equal("Age is required", a.Message, "the message for an empty age");
        Expect.Throws<ArgumentException>(() => People.ParseAge(null), "ParseAge(null)");
    }

    [Check("Text that is not a number throws InvalidAgeException")]
    public void NotANumber()
    {
        var t = LabCode.Type("InvalidAgeException");
        Expect.True(typeof(Exception).IsAssignableFrom(t), "InvalidAgeException must derive from Exception.");
        try
        {
            People.ParseAge("abc");
            Expect.Fail("ParseAge(\"abc\"): expected InvalidAgeException, but nothing was thrown.");
        }
        catch (Exception ex) when (ex is not CheckFailed)
        {
            Expect.Equal("InvalidAgeException", ex.GetType().Name, "the exception type for ParseAge(\"abc\")");
            Expect.Equal("'abc' is not a number", ex.Message, "the message for ParseAge(\"abc\")");
        }
    }

    [Check("Ages below 0 or above 150 throw ArgumentOutOfRangeException")]
    public void Range()
    {
        Expect.Throws<ArgumentOutOfRangeException>(() => People.ParseAge("-1"), "ParseAge(\"-1\")");
        Expect.Throws<ArgumentOutOfRangeException>(() => People.ParseAge("151"), "ParseAge(\"151\")");
    }

    [Check("TryParseAge returns null instead of throwing")]
    public void TryParse()
    {
        Expect.Equal<int?>(42, People.TryParseAge("42"), "TryParseAge(\"42\")");
        Expect.Equal<int?>(null, People.TryParseAge("abc"), "TryParseAge(\"abc\")");
        Expect.Equal<int?>(null, People.TryParseAge(""), "TryParseAge(\"\")");
        Expect.Equal<int?>(null, People.TryParseAge("200"), "TryParseAge(\"200\")", "ArgumentOutOfRangeException is an ArgumentException too: catch it.");
    }
}
