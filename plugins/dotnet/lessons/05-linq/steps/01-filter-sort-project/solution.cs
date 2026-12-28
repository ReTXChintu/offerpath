var jobs = SampleData.Jobs;
Console.WriteLine(string.Join(", ", JobQueries.RemoteTitles(jobs)));
Console.WriteLine(JobQueries.HighestPaidIn(jobs, "Pune")?.Title ?? "none");

public static class JobQueries
{
    public static List<string> RemoteTitles(IEnumerable<Job> jobs) =>
        jobs.Where(j => j.Remote)
            .OrderByDescending(j => j.Salary)
            .Select(j => j.Title)
            .ToList();

    public static Job? HighestPaidIn(IEnumerable<Job> jobs, string city) =>
        jobs.Where(j => j.City == city).MaxBy(j => j.Salary);

    public static bool AllPayAtLeast(IEnumerable<Job> jobs, decimal minimum) =>
        jobs.All(j => j.Salary >= minimum);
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
