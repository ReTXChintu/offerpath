using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

using var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
var options = new DbContextOptionsBuilder<JobsDb>()
    .UseSqlite(connection)
    .LogTo(Console.WriteLine, new[] { DbLoggerCategory.Database.Command.Name }, LogLevel.Information)  // print the SQL
    .Options;
using var db = new JobsDb(options);
db.Database.EnsureCreated();
JobsDb.Seed(db);

foreach (var row in await JobQueries.ListAsync(db))
    Console.WriteLine(row);

public record JobSummary(int Id, string Title, string Company, int SkillCount);

public static class JobQueries
{
    public static async Task<List<JobSummary>> ListAsync(JobsDb db)
    {
        // Works, but N+1: one query for the jobs, then more queries for EVERY job. TODO: one query.
        var result = new List<JobSummary>();
        foreach (var job in await db.Jobs.OrderBy(j => j.Title).ToListAsync())
        {
            var company = await db.Companies.FirstAsync(c => c.Id == job.CompanyId);
            var skills = await db.Entry(job).Collection(j => j.Skills).Query().CountAsync();
            result.Add(new JobSummary(job.Id, job.Title, company.Name, skills));
        }
        return result;
    }
}

// Given: the model from the last step, plus sample data.

public class Company
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public List<Job> Jobs { get; set; } = new();
}

public class Job
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public decimal Salary { get; set; }
    public bool Remote { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;
    public List<Skill> Skills { get; set; } = new();
}

public class Skill
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public List<Job> Jobs { get; set; } = new();
}

public class JobsDb(DbContextOptions<JobsDb> options) : DbContext(options)
{
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<Skill> Skills => Set<Skill>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Company>().Property(c => c.Name).HasMaxLength(100);
        model.Entity<Job>().Property(j => j.Title).HasMaxLength(200);
        model.Entity<Job>().Property(j => j.Salary).HasPrecision(18, 2);
        model.Entity<Job>().HasMany(j => j.Skills).WithMany(s => s.Jobs);
    }

    public static void Seed(JobsDb db)
    {
        var csharp = new Skill { Name = "C#" };
        var react = new Skill { Name = "React" };
        var sql = new Skill { Name = "SQL" };
        db.Companies.AddRange(
            new Company { Name = "Acme", Jobs = { new Job { Title = "React Developer", Salary = 1_400_000, Remote = true, Skills = { react } },
                                                  new Job { Title = "Full Stack Engineer", Salary = 2_000_000, Skills = { react, csharp, sql } } } },
            new Company { Name = "Globex", Jobs = { new Job { Title = ".NET Developer", Salary = 1_800_000, Skills = { csharp, sql } } } },
            new Company { Name = "Initech", Jobs = { new Job { Title = "Backend Engineer", Salary = 1_600_000, Remote = true, Skills = { csharp } },
                                                     new Job { Title = "Data Engineer", Salary = 1_700_000, Skills = { sql } } } });
        db.SaveChanges();
        db.ChangeTracker.Clear();
    }
}
