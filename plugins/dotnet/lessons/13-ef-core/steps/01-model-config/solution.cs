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
    public DbSet<Skill> Skills => Set<Skill>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Company>(e =>
        {
            e.Property(c => c.Name).IsRequired().HasMaxLength(100);
            e.HasIndex(c => c.Name).IsUnique();
        });

        model.Entity<Job>(e =>
        {
            e.Property(j => j.Title).IsRequired().HasMaxLength(200);
            e.Property(j => j.Salary).HasPrecision(18, 2);
            e.HasOne(j => j.Company)
             .WithMany(c => c.Jobs)
             .HasForeignKey(j => j.CompanyId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasMany(j => j.Skills).WithMany(s => s.Jobs);
        });

        model.Entity<Skill>(e =>
        {
            e.Property(s => s.Name).IsRequired().HasMaxLength(50);
            e.HasIndex(s => s.Name).IsUnique();
        });
    }
}
