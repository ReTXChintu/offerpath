using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);
// TODO: AddControllers and a SINGLETON JobStore

var app = builder.Build();
// TODO: MapControllers

app.Run();

// TODO: [ApiController] at api/jobs, extending ControllerBase, with the five actions
public class JobsController
{
}

public record Job(int Id, string Title, string Company);
public record CreateJob(string Title, string Company);

// A tiny in-memory "database".
public class JobStore
{
    private readonly List<Job> _jobs = new();
    private int _nextId = 1;

    public IReadOnlyList<Job> All() { lock (_jobs) return _jobs.ToList(); }
    public Job? Find(int id) { lock (_jobs) return _jobs.FirstOrDefault(j => j.Id == id); }

    public Job Add(CreateJob input)
    {
        lock (_jobs)
        {
            var job = new Job(_nextId++, input.Title, input.Company);
            _jobs.Add(job);
            return job;
        }
    }

    public bool Update(int id, CreateJob input)
    {
        lock (_jobs)
        {
            var i = _jobs.FindIndex(j => j.Id == id);
            if (i < 0) return false;
            _jobs[i] = new Job(id, input.Title, input.Company);
            return true;
        }
    }

    public bool Delete(int id) { lock (_jobs) return _jobs.RemoveAll(j => j.Id == id) > 0; }
}
