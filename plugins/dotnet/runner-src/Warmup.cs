using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Lab;

// Runs EF Core + SQLite once at startup so the first EF lesson check is not slow (JIT warm-up).
static class EfWarmup
{
    class Parent { public int Id { get; set; } public string Name { get; set; } = ""; public List<Child> Children { get; set; } = new(); }
    class Child { public int Id { get; set; } public decimal Amount { get; set; } public int ParentId { get; set; } public Parent Parent { get; set; } = null!; }
    class Db(DbContextOptions<Db> o) : DbContext(o)
    {
        public DbSet<Parent> Parents => Set<Parent>();
        public DbSet<Child> Children => Set<Child>();
        protected override void OnModelCreating(ModelBuilder m) => m.Entity<Child>().Property(c => c.Amount).HasPrecision(18, 2);
    }

    public static async Task RunAsync()
    {
        using var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        await using var db = new Db(new DbContextOptionsBuilder<Db>().UseSqlite(conn).Options);
        await db.Database.EnsureCreatedAsync();
        db.Parents.Add(new Parent { Name = "a", Children = { new Child { Amount = 1 } } });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        _ = await db.Parents.AsNoTracking().Include(p => p.Children).OrderBy(p => p.Name).ToListAsync();
        _ = await db.Children.Where(c => c.Parent.Name == "a").Select(c => new { c.Id, c.Parent.Name, n = c.Parent.Children.Count }).ToListAsync();
        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            (await db.Children.FirstAsync()).Amount = 2;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        _ = await db.Parents.FromSql($"SELECT * FROM Parents WHERE Name = {"a"}").CountAsync();
    }
}
