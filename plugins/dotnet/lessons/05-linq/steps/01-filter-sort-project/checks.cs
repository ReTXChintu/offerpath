using Lab;
namespace LabChecks;

public class Checks
{
    static List<Job> Data() =>
    [
        new("A", "c1", "Pune", 100m, ["x", "y"], true),
        new("B", "c2", "Pune", 300m, ["y", "z"], false),
        new("C", "c3", "Delhi", 200m, ["y", "a"], true),
        new("D", "c4", "Delhi", 400m, ["z"], true),
    ];

    [Check("RemoteTitles: remote jobs, highest salary first")]
    public void Remote() => Expect.Seq(new[] { "D", "C", "A" }, JobQueries.RemoteTitles(Data()), "RemoteTitles", "Filter on Remote, then OrderByDescending on Salary, then Select the Title.");

    [Check("HighestPaidIn returns the best job in a city, or null")]
    public void Highest()
    {
        Expect.Equal("B", JobQueries.HighestPaidIn(Data(), "Pune")?.Title, "HighestPaidIn(\"Pune\").Title");
        Expect.Equal<Job?>(null, JobQueries.HighestPaidIn(Data(), "Mumbai"), "HighestPaidIn(\"Mumbai\")");
    }

    [Check("AllPayAtLeast checks every job")]
    public void All()
    {
        Expect.Equal(true, JobQueries.AllPayAtLeast(Data(), 100m), "AllPayAtLeast(100)");
        Expect.Equal(false, JobQueries.AllPayAtLeast(Data(), 101m), "AllPayAtLeast(101)");
        Expect.Equal(true, JobQueries.AllPayAtLeast(new List<Job>(), 5m), "AllPayAtLeast on an empty list (like JS every: true)");
    }
}
