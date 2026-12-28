using Xunit;

public class SalaryParserTests
{
    [Fact]
    public void ParseAnnual_PlainNumber_IsYearly()
    {
        Assert.Equal(900000m, SalaryParser.ParseAnnual("900000"));
    }

    [Theory]
    [InlineData("12 LPA", 1200000)]
    [InlineData("12.5 lpa", 1250000)]
    [InlineData("50,000/month", 600000)]
    [InlineData("₹1,200,000", 1200000)]
    public void ParseAnnual_KnownFormats_ReturnsYearlyAmount(string text, double expected)
    {
        Assert.Equal((decimal)expected, SalaryParser.ParseAnnual(text));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("competitive")]
    [InlineData("-5 LPA")]
    public void ParseAnnual_BadInput_ThrowsFormatException(string text)
    {
        Assert.Throws<FormatException>(() => SalaryParser.ParseAnnual(text));
    }

    [Theory]
    [InlineData("10 LPA", true)]
    [InlineData("12 LPA", true)]   // exactly the budget
    [InlineData("13 LPA", false)]
    public void IsWithinBudget_ComparesWithMax(string text, bool expected)
    {
        Assert.Equal(expected, SalaryParser.IsWithinBudget(text, 1_200_000m));
    }
}
