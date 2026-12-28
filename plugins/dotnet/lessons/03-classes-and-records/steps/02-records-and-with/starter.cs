var job = new JobPosting("React Developer", "Acme", 1_200_000m);
var raised = Offers.WithRaise(job, 10);
Console.WriteLine(job);
Console.WriteLine(raised);

public record JobPosting(string Title, string Company, decimal Salary);

public static class Offers
{
    // TODO: a copy with the salary raised by percent %
    public static JobPosting WithRaise(JobPosting job, decimal percent) => job;

    // TODO: same title and company, any salary (use with and ==)
    public static bool SameRole(JobPosting a, JobPosting b) => a == b;
}
