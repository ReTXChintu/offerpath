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

    public Job? GetById(int id) => _jobs.FirstOrDefault(j => j.Id == id);
    public IReadOnlyList<Job> GetAll() => _jobs;                  // TODO: in id order
    public Job Add(Job job) { _jobs.Add(job); return job; }       // TODO: next id 1, 2, 3...
    public bool Delete(int id) => false;                          // TODO
}

// TODO: a decorator: pass every call to inner, and log Add and successful Delete
public class LoggingJobRepository : IJobRepository
{
    public LoggingJobRepository(IJobRepository inner) { }

    public List<string> Log { get; } = new();

    public Job? GetById(int id) => null;
    public IReadOnlyList<Job> GetAll() => new List<Job>();
    public Job Add(Job job) => job;
    public bool Delete(int id) => false;
}
