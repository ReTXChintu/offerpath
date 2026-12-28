using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddControllers();
builder.Services.AddSingleton<JobStore>();

var app = builder.Build();
app.MapControllers();

app.Run();

[ApiController]
[Route("api/jobs")]
public class JobsController(JobStore store) : ControllerBase
{
    [HttpGet]
    public IEnumerable<Job> GetAll() => store.All();

    [HttpGet("{id:int}")]
    public ActionResult<Job> GetById(int id) =>
        store.Find(id) is { } job ? job : NotFound();

    [HttpPost]
    public ActionResult<Job> Create(CreateJob input)
    {
        var job = store.Add(input);
        return CreatedAtAction(nameof(GetById), new { id = job.Id }, job);
    }

    [HttpPut("{id:int}")]
    public IActionResult Update(int id, CreateJob input) =>
        store.Update(id, input) ? NoContent() : NotFound();

    [HttpDelete("{id:int}")]
    public IActionResult Delete(int id) =>
        store.Delete(id) ? NoContent() : NotFound();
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
