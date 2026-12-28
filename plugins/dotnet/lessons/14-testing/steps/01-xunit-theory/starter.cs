using Xunit;

public class SalaryParserTests
{
    [Fact]
    public void ParseAnnual_PlainNumber_IsYearly()
    {
        Assert.Equal(900000m, SalaryParser.ParseAnnual("900000"));
    }

    // TODO: a [Theory] with [InlineData] for "12 LPA", "12.5 lpa", "50,000/month", "₹1,200,000"

    // TODO: FormatException for empty, blank, unknown and negative input (Assert.Throws)

    // TODO: IsWithinBudget below, exactly at, and above the budget
}
