using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

using var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
var options = new DbContextOptionsBuilder<BudgetDb>().UseSqlite(connection).Options;
using (var db = new BudgetDb(options)) { db.Database.EnsureCreated(); BudgetDb.Seed(db); }

using (var db = new BudgetDb(options))
{
    try { await BudgetService.TransferBudgetAsync(db, 1, 99, 200); }
    catch (KeyNotFoundException e) { Console.WriteLine(e.Message); }
}
using (var db = new BudgetDb(options))
    Console.WriteLine($"Acme's budget after the failed transfer: {db.Companies.Single(c => c.Id == 1).Budget} (should be 1000)");

public static class BudgetService
{
    public static async Task TransferBudgetAsync(BudgetDb db, int fromId, int toId, decimal amount)
    {
        await using var tx = await db.Database.BeginTransactionAsync();

        var from = await db.Companies.FindAsync(fromId) ?? throw new KeyNotFoundException($"Company {fromId} not found");
        if (from.Budget < amount) throw new InvalidOperationException("Not enough budget");
        from.Budget -= amount;
        await db.SaveChangesAsync();

        var to = await db.Companies.FindAsync(toId) ?? throw new KeyNotFoundException($"Company {toId} not found");
        to.Budget += amount;
        await db.SaveChangesAsync();

        db.Audit.Add(new AuditEntry { Message = $"Moved {amount} from {fromId} to {toId}" });
        await db.SaveChangesAsync();

        await tx.CommitAsync();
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
