using Lab;
namespace LabChecks;

public class Checks
{
    static List<Job> Data() =>
    [
        new("A", "c1", "Pune", 100m, ["x"], true),
        new("B", "c2", "Pune", 300m, ["y"], false),
        new("C", "c3", "Delhi", 200m, ["y"], true),
        new("D", "c4", "Delhi", 400m, ["z"], true),
        new("E", "c5", "Agra", 50m, ["z"], false),
    ];

    [Check("AverageSalaryByCity groups by city")]
    public void Avg()
    {
        var d = JobQueries.AverageSalaryByCity(Data());
        Expect.Equal(3, d.Count, "the number of cities");
        Expect.Equal(200m, d.GetValueOrDefault("Pune"), "the average for Pune ((100 + 300) / 2)");
        Expect.Equal(300m, d.GetValueOrDefault("Delhi"), "the average for Delhi ((200 + 400) / 2)");
    }

    [Check("RemoteCountByCity counts only remote jobs")]
    public void Remote()
    {
        var d = JobQueries.RemoteCountByCity(Data());
        Expect.Equal(1, d.GetValueOrDefault("Pune"), "remote jobs in Pune");
        Expect.Equal(2, d.GetValueOrDefault("Delhi"), "remote jobs in Delhi");
        Expect.Equal(false, d.ContainsKey("Agra"), "Agra is in the dictionary", "Agra has no remote job: filter before you group.");
    }
}
