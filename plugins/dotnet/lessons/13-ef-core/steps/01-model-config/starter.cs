using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

using var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
var options = new DbContextOptionsBuilder<JobsDb>().UseSqlite(connection).Options;
using var db = new JobsDb(options);
Console.WriteLine(db.Database.GenerateCreateScript());   // the SQL for your model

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
    // TODO: Skills

    protected override void OnModelCreating(ModelBuilder model)
    {
        // TODO: configure Company, Job and Skill
    }
}
