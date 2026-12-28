using Moq;
using Xunit;

public class ApplicationServiceTests
{
    static readonly DateOnly Today = new(2026, 4, 1);
    const string Candidate = "asha@example.com";

    static (ApplicationService service, Mock<IJobRepository> repo, Mock<IEmailSender> email) Create(DateOnly closing, bool alreadyApplied = false)
    {
        var repo = new Mock<IJobRepository>();
        repo.Setup(r => r.GetJob(1)).Returns(new Job(1, "React Developer", closing));
        repo.Setup(r => r.HasApplied(1, Candidate)).Returns(alreadyApplied);
        var email = new Mock<IEmailSender>();
        var clock = new Mock<IClock>();
        clock.Setup(c => c.Today).Returns(Today);
        return (new ApplicationService(repo.Object, email.Object, clock.Object), repo, email);
    }

    [Fact]
    public void Apply_OpenJob_SavesAndSendsOneEmail()
    {
        var (service, repo, email) = Create(Today.AddDays(10));

        var result = service.Apply(1, Candidate);

        Assert.Equal(ApplyResult.Success, result);
        repo.Verify(r => r.Save(It.Is<Application>(a => a.JobId == 1 && a.CandidateEmail == Candidate)), Times.Once());
        email.Verify(e => e.Send(Candidate, "Applied: React Developer"), Times.Once());
        email.Verify(e => e.Send(It.IsAny<string>(), It.IsAny<string>()), Times.Once());
    }

    [Fact]
    public void Apply_JobClosesToday_IsStillOpen()
    {
        var (service, _, _) = Create(Today);
        Assert.Equal(ApplyResult.Success, service.Apply(1, Candidate));
    }

    [Fact]
    public void Apply_ClosedJob_ReturnsClosed_NoSave_NoEmail()
    {
        var (service, repo, email) = Create(Today.AddDays(-1));

        Assert.Equal(ApplyResult.Closed, service.Apply(1, Candidate));
        repo.Verify(r => r.Save(It.IsAny<Application>()), Times.Never());
        email.Verify(e => e.Send(It.IsAny<string>(), It.IsAny<string>()), Times.Never());
    }

    [Fact]
    public void Apply_AlreadyApplied_ReturnsDuplicate_NoSave_NoEmail()
    {
        var (service, repo, email) = Create(Today.AddDays(5), alreadyApplied: true);

        Assert.Equal(ApplyResult.Duplicate, service.Apply(1, Candidate));
        repo.Verify(r => r.Save(It.IsAny<Application>()), Times.Never());
        email.Verify(e => e.Send(It.IsAny<string>(), It.IsAny<string>()), Times.Never());
    }

    [Fact]
    public void Apply_MissingJob_Throws()
    {
        var (service, _, _) = Create(Today);
        Assert.Throws<KeyNotFoundException>(() => service.Apply(99, Candidate));
    }
}
