using System.Globalization;

public static class SalaryParser
{
    /// <summary>
    /// Turns salary text from job posts into a yearly amount in rupees.
    ///   "12 LPA", "12.5 lpa"   lakhs per annum (1 lakh = 100,000)
    ///   "50,000/month"         monthly, times 12
    ///   "₹1,200,000"           already yearly
    /// Throws FormatException for empty, unknown or negative input.
    /// </summary>
    public static decimal ParseAnnual(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) throw new FormatException("Salary is empty");
        var t = text.Trim().ToLowerInvariant().Replace(",", "").Replace("₹", "").Trim();

        if (t.EndsWith("lpa"))
        {
            var amount = Number(t[..^3], text);
            return amount * 100_000m;
        }
        if (t.EndsWith("/month"))
        {
            var amount = Number(t[..^6], text);
            return amount * 12;
        }
        return Number(t, text);
    }

    public static bool IsWithinBudget(string text, decimal maxAnnual) => ParseAnnual(text) <= maxAnnual;

    static decimal Number(string part, string original)
    {
        if (!decimal.TryParse(part.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var n))
            throw new FormatException($"Unknown salary format: {original}");
        if (n < 0) throw new FormatException("Salary can't be negative");
        return n;
    }
}
