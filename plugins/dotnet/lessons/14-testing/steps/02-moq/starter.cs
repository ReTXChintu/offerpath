using Moq;
using Xunit;

public class ApplicationServiceTests
{
    static readonly DateOnly Today = new(2026, 4, 1);

    [Fact]
    public void Apply_OpenJob_ReturnsSuccess()
    {
        var repo = new Mock<IJobRepository>();
        repo.Setup(r => r.GetJob(1)).Returns(new Job(1, "React Developer", Today.AddDays(10)));
        var email = new Mock<IEmailSender>();
        var clock = new Mock<IClock>();
        clock.Setup(c => c.Today).Returns(Today);
        var service = new ApplicationService(repo.Object, email.Object, clock.Object);

        var result = service.Apply(1, "asha@example.com");

        Assert.Equal(ApplyResult.Success, result);
        // TODO: verify it was saved once and exactly one email was sent
    }

    // TODO: missing job, closed yesterday, closes today, duplicate
}
