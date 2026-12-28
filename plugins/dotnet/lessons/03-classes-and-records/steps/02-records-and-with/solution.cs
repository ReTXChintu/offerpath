var job = new JobPosting("React Developer", "Acme", 1_200_000m);
var raised = Offers.WithRaise(job, 10);
Console.WriteLine(job);
Console.WriteLine(raised);

public record JobPosting(string Title, string Company, decimal Salary);

public static class Offers
{
    public static JobPosting WithRaise(JobPosting job, decimal percent) =>
        job with { Salary = job.Salary * (1 + percent / 100m) };

    public static bool SameRole(JobPosting a, JobPosting b) => a with { Salary = 0 } == b with { Salary = 0 };
}
