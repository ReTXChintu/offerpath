using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddControllers();
builder.Services.AddSingleton<CandidateStore>();
var app = builder.Build();
app.MapControllers();
app.Run();

// TODO: validation attributes
public class CandidateRequest
{
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public int YearsOfExperience { get; set; }
    public List<string> Skills { get; set; } = new();
}

[ApiController]
[Route("api/candidates")]
public class CandidatesController(CandidateStore store) : ControllerBase
{
    [HttpPost]
    public ActionResult<Candidate> Create(CandidateRequest request)
    {
        var candidate = store.Add(request);
        return CreatedAtAction(nameof(GetById), new { id = candidate.Id }, candidate);
    }

    [HttpGet("{id:int}")]
    public ActionResult<Candidate> GetById(int id) =>
        store.Find(id) is { } c ? c : NotFound();

    // TODO: GET api/candidates/search?skill=react&minYears=2

    // TODO: GET /api/whoami reading the X-User header
}

public record Candidate(int Id, string Name, string Email, int YearsOfExperience, List<string> Skills);

public class CandidateStore
{
    private readonly List<Candidate> _items = new();
    private int _nextId = 1;
    public IReadOnlyList<Candidate> All() { lock (_items) return _items.ToList(); }
    public Candidate? Find(int id) { lock (_items) return _items.FirstOrDefault(c => c.Id == id); }
    public Candidate Add(CandidateRequest r)
    {
        lock (_items)
        {
            var c = new Candidate(_nextId++, r.Name, r.Email, r.YearsOfExperience, r.Skills);
            _items.Add(c);
            return c;
        }
    }
}
