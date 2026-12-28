using Lab;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
namespace LabChecks;

public class Checks
{
    static (DbContextOptions<BudgetDb> options, SqliteConnection conn) NewDb()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var options = new DbContextOptionsBuilder<BudgetDb>().UseSqlite(conn).Options;
        using var db = new BudgetDb(options);
        db.Database.EnsureCreated();
        BudgetDb.Seed(db);
        return (options, conn);
    }

    static (decimal acme, decimal globex, int audit) State(DbContextOptions<BudgetDb> options)
    {
        using var db = new BudgetDb(options);   // a fresh context, like the next request
        return (db.Companies.Single(c => c.Id == 1).Budget, db.Companies.Single(c => c.Id == 2).Budget, db.Audit.Count());
    }

    [Check("A successful transfer moves the budget and writes one audit entry")]
    public async Task Transfer()
    {
        var (options, conn) = NewDb();
        using (conn)
        {
            using (var db = new BudgetDb(options)) await BudgetService.TransferBudgetAsync(db, 1, 2, 200);
            var (acme, globex, audit) = State(options);
            Expect.Equal(800m, acme, "Acme budget after moving 200");
            Expect.Equal(700m, globex, "Globex budget after receiving 200");
            Expect.Equal(1, audit, "audit entries");
            using var check = new BudgetDb(options);
            Expect.Equal("Moved 200 from 1 to 2", check.Audit.Single().Message, "audit message");
        }
    }

    [Check("A failure in a later step rolls back the earlier steps")]
    public async Task Rollback()
    {
        var (options, conn) = NewDb();
        using (conn)
        {
            using (var db = new BudgetDb(options))
                await Expect.ThrowsAsync<KeyNotFoundException>(() => BudgetService.TransferBudgetAsync(db, 1, 99, 200), "transfer to a company that doesn't exist");
            var (acme, _, audit) = State(options);
            Expect.Equal(1000m, acme, "Acme budget after a FAILED transfer (step 1 was saved and not rolled back: use a transaction)");
            Expect.Equal(0, audit, "audit entries after a failed transfer");

            using (var db = new BudgetDb(options))
                await Expect.ThrowsAsync<InvalidOperationException>(() => BudgetService.TransferBudgetAsync(db, 2, 1, 5000), "transfer of more than the budget");
            Expect.Equal(500m, State(options).globex, "Globex budget after a refused transfer");
        }
    }
}
