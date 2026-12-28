public record Job(int Id, string Title, DateOnly ClosingDate);
public record Application(int JobId, string CandidateEmail, DateOnly AppliedOn);
public enum ApplyResult { Success, Closed, Duplicate }

public interface IJobRepository
{
    Job? GetJob(int id);
    bool HasApplied(int jobId, string candidateEmail);
    void Save(Application application);
}

public interface IEmailSender
{
    void Send(string to, string subject);
}

public interface IClock
{
    DateOnly Today { get; }
}

public class ApplicationService
{
    private readonly IJobRepository _repo;
    private readonly IEmailSender _email;
    private readonly IClock _clock;

    public ApplicationService(IJobRepository repo, IEmailSender email, IClock clock)
    {
        _repo = repo;
        _email = email;
        _clock = clock;
    }

    public ApplyResult Apply(int jobId, string candidateEmail)
    {
        var job = _repo.GetJob(jobId) ?? throw new KeyNotFoundException($"Job {jobId} not found");
        var today = _clock.Today;

        if (job.ClosingDate < today)
        {
            return ApplyResult.Closed;
        }

        if (_repo.HasApplied(jobId, candidateEmail))
            return ApplyResult.Duplicate;

        _repo.Save(new Application(jobId, candidateEmail, today));
        _email.Send(candidateEmail, $"Applied: {job.Title}");
        return ApplyResult.Success;
    }
}
