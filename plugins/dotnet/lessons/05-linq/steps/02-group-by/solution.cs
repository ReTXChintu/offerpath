var jobs = SampleData.Jobs;
Console.WriteLine(string.Join(", ", JobQueries.AverageSalaryByCity(jobs)));
Console.WriteLine(string.Join(", ", JobQueries.RemoteCountByCity(jobs)));

public static class JobQueries
{
    public static Dictionary<string, decimal> AverageSalaryByCity(IEnumerable<Job> jobs) =>
        jobs.GroupBy(j => j.City)
            .ToDictionary(g => g.Key, g => g.Average(j => j.Salary));

    public static Dictionary<string, int> RemoteCountByCity(IEnumerable<Job> jobs) =>
        jobs.Where(j => j.Remote)
            .GroupBy(j => j.City)
            .ToDictionary(g => g.Key, g => g.Count());
}

public record Job(string Title, string Company, string City, decimal Salary, string[] Skills, bool Remote);

public static class SampleData
{
    public static readonly List<Job> Jobs =
    [
        new("React Developer", "Acme", "Pune", 1_400_000m, ["React", "TypeScript", "CSS"], true),
        new(".NET Developer", "Globex", "Bengaluru", 1_800_000m, ["C#", "ASP.NET Core", "SQL"], false),
        new("Full Stack Engineer", "Initech", "Bengaluru", 2_200_000m, ["React", "C#", "Azure"], true),
        new("Node Developer", "Umbrella", "Pune", 1_200_000m, ["Node.js", "TypeScript", "MongoDB"], false),
        new("Senior .NET Engineer", "Hooli", "Hyderabad", 2_600_000m, ["C#", "Azure", "SQL"], true),
    ];
}
