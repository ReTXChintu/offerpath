using Lab;
namespace LabChecks;

public class Checks
{
    [Check("Describe handles null and numbers")]
    public void Numbers()
    {
        Expect.Equal("nothing", Patterns.Describe(null), "Describe(null)");
        Expect.Equal("negative number", Patterns.Describe(-3), "Describe(-3)");
        Expect.Equal("zero", Patterns.Describe(0), "Describe(0)");
        Expect.Equal("number", Patterns.Describe(42), "Describe(42)");
    }

    [Check("Describe handles strings")]
    public void Strings()
    {
        Expect.Equal("empty text", Patterns.Describe(""), "Describe(\"\")");
        Expect.Equal("text of 5 chars", Patterns.Describe("hello"), "Describe(\"hello\")");
    }

    [Check("Describe handles jobs and anything else")]
    public void Objects()
    {
        Expect.Equal("remote job", Patterns.Describe(new Job("Dev", true)), "Describe(a remote Job)");
        Expect.Equal("office job", Patterns.Describe(new Job("Dev", false)), "Describe(an office Job)");
        Expect.Equal("unknown", Patterns.Describe(3.5), "Describe(3.5)");
    }

    [Check("ShippingFee follows the rules")]
    public void Fee()
    {
        Expect.Equal(0m, Patterns.ShippingFee("IN", 500m), "ShippingFee(\"IN\", 500)");
        Expect.Equal(40m, Patterns.ShippingFee("IN", 499.99m), "ShippingFee(\"IN\", 499.99)");
        Expect.Equal(0m, Patterns.ShippingFee("US", 5000m), "ShippingFee(\"US\", 5000)");
        Expect.Equal(250m, Patterns.ShippingFee("US", 4999m), "ShippingFee(\"US\", 4999)");
    }
}
