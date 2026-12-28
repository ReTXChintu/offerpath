using Lab;
namespace LabChecks;

public class Checks
{
    [Check("Greet says good morning, afternoon or evening at the right hours")]
    public void Greet()
    {
        Expect.Equal("Good morning, Asha!", Basics.Greet("Asha", 9), "Greet(\"Asha\", 9)");
        Expect.Equal("Good morning, Ravi!", Basics.Greet("Ravi", 0), "Greet(\"Ravi\", 0)");
        Expect.Equal("Good afternoon, Asha!", Basics.Greet("Asha", 12), "Greet(\"Asha\", 12)", "12 is no longer morning: use < 12.");
        Expect.Equal("Good afternoon, Asha!", Basics.Greet("Asha", 17), "Greet(\"Asha\", 17)");
        Expect.Equal("Good evening, Asha!", Basics.Greet("Asha", 18), "Greet(\"Asha\", 18)", "18 is already evening: use < 18 for the afternoon.");
    }

    [Check("TotalWithGst adds 18% and rounds to 2 decimals")]
    public void Gst()
    {
        Expect.Equal(118.00m, Basics.TotalWithGst(100m, 1), "TotalWithGst(100, 1)");
        Expect.Equal(1768.23m, Basics.TotalWithGst(499.50m, 3), "TotalWithGst(499.50, 3)", "Did you multiply by the quantity and round to 2 decimals?");
        Expect.Equal(0.12m, Basics.TotalWithGst(0.10m, 1), "TotalWithGst(0.10, 1) (0.118 rounds to 0.12)");
        Expect.Equal(0m, Basics.TotalWithGst(250m, 0), "TotalWithGst(250, 0)");
    }
}
