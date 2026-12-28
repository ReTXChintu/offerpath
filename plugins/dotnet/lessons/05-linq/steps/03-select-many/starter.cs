Console.WriteLine(string.Join(", ", JobQueries.TopSkills(SampleData.Jobs, 3)));

public static class JobQueries
{
    // TODO: the n most common skills; ties sorted A to Z
    public static List<string> TopSkills(IEnumerable<Job> jobs, int n) => new();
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
