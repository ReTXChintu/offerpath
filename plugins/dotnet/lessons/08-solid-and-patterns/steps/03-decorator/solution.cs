var repo = new LoggingJobRepository(new InMemoryJobRepository());
repo.Add(new Job(0, "React Dev"));
repo.Add(new Job(0, ".NET Dev"));
Console.WriteLine(string.Join(", ", repo.GetAll()));
Console.WriteLine(string.Join(" | ", repo.Log));

public record Job(int Id, string Title);

public interface IJobRepository
{
    Job? GetById(int id);
    IReadOnlyList<Job> GetAll();
    Job Add(Job job);
    bool Delete(int id);
}

public class InMemoryJobRepository : IJobRepository
{
    private readonly List<Job> _jobs = new();
    private int _nextId = 1;

    public Job? GetById(int id) => _jobs.FirstOrDefault(j => j.Id == id);

    public IReadOnlyList<Job> GetAll() => _jobs.OrderBy(j => j.Id).ToList();

    public Job Add(Job job)
    {
        var saved = job with { Id = _nextId++ };
        _jobs.Add(saved);
        return saved;
    }

    public bool Delete(int id) => _jobs.RemoveAll(j => j.Id == id) > 0;
}

// Decorator: same interface, wraps another repository, adds logging.
public class LoggingJobRepository(IJobRepository inner) : IJobRepository
{
    public List<string> Log { get; } = new();

    public Job? GetById(int id) => inner.GetById(id);

    public IReadOnlyList<Job> GetAll() => inner.GetAll();

    public Job Add(Job job)
    {
        var saved = inner.Add(job);
        Log.Add($"Added {saved.Id}: {saved.Title}");
        return saved;
    }

    public bool Delete(int id)
    {
        var deleted = inner.Delete(id);
        if (deleted) Log.Add($"Deleted {id}");
        return deleted;
    }
}
