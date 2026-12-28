using Lab;
namespace LabChecks;

public class Checks
{
    [Check("WithRaise returns a raised copy")]
    public void Raise()
    {
        var job = new JobPosting("Dev", "Acme", 1000000m);
        var raised = Offers.WithRaise(job, 10);
        Expect.Equal(1100000m, raised.Salary, "Salary after a 10% raise on 1000000");
        Expect.True(!ReferenceEquals(job, raised), "WithRaise must return a new object: use a with expression.");
        Expect.Equal(new JobPosting("Dev", "Acme", 1100000m), raised, "the raised posting (records compare by value)");
    }

    [Check("The original posting does not change")]
    public void Original()
    {
        var job = new JobPosting("Dev", "Acme", 1000000m);
        Offers.WithRaise(job, 25);
        Expect.Equal(1000000m, job.Salary, "the original Salary after WithRaise");
    }

    [Check("SameRole ignores the salary")]
    public void Same()
    {
        var a = new JobPosting("Dev", "Acme", 10m);
        Expect.Equal(true, Offers.SameRole(a, new JobPosting("Dev", "Acme", 99m)), "SameRole(Dev at Acme for 10, Dev at Acme for 99)");
        Expect.Equal(false, Offers.SameRole(a, new JobPosting("Dev", "Globex", 10m)), "SameRole with another company");
        Expect.Equal(false, Offers.SameRole(a, new JobPosting("QA", "Acme", 10m)), "SameRole with another title");
    }
}
