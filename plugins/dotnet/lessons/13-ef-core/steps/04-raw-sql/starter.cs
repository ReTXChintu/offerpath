using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

using var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
var options = new DbContextOptionsBuilder<BudgetDb>().UseSqlite(connection).Options;
using (var db = new BudgetDb(options)) { db.Database.EnsureCreated(); BudgetDb.Seed(db); }

using (var db = new BudgetDb(options))
{
    foreach (var job in await BudgetService.SearchJobsAsync(db, "' OR 1=1 --"))
        Console.WriteLine($"Found (should be nothing!): {job.Title}");
}

public static class BudgetService
{
    public static Task<List<Job>> SearchJobsAsync(BudgetDb db, string term)
    {
        // ✗ SQL injection! TODO: use FromSql with an interpolated parameter
        return db.Jobs.FromSqlRaw("SELECT * FROM Jobs WHERE Title LIKE '%" + term + "%'").OrderBy(j => j.Id).ToListAsync();
    }
}

// Given: a small model for this step.

public class Company
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public decimal Budget { get; set; }
}

public class Job
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
}

public class AuditEntry
{
    public int Id { get; set; }
    public string Message { get; set; } = "";
}

public class BudgetDb(DbContextOptions<BudgetDb> options) : DbContext(options)
{
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<AuditEntry> Audit => Set<AuditEntry>();

    public static void Seed(BudgetDb db)
    {
        db.Companies.AddRange(new Company { Name = "Acme", Budget = 1000 }, new Company { Name = "Globex", Budget = 500 });
        db.Jobs.AddRange(new Job { Title = "React Developer" }, new Job { Title = ".NET Developer" }, new Job { Title = "QA Engineer" });
        db.SaveChanges();
        db.ChangeTracker.Clear();
    }
}
