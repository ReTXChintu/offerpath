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

    [Check("SearchJobsAsync finds jobs by title")]
    public async Task Search()
    {
        var (options, conn) = NewDb();
        using (conn)
        {
            using var db = new BudgetDb(options);
            Expect.Seq(new[] { "React Developer", ".NET Developer" }, (await BudgetService.SearchJobsAsync(db, "Developer")).Select(j => j.Title), "titles for \"Developer\"");
            Expect.Seq(new[] { "QA Engineer" }, (await BudgetService.SearchJobsAsync(db, "QA")).Select(j => j.Title), "titles for \"QA\"");
            Expect.Seq(new[] { "React Developer" }, (await BudgetService.SearchJobsAsync(db, "React")).Select(j => j.Title), "titles for \"React\"");
        }
    }

    [Check("SearchJobsAsync is safe from SQL injection")]
    public async Task Injection()
    {
        var (options, conn) = NewDb();
        using (conn)
        {
            using var db = new BudgetDb(options);
            List<Job> found;
            try { found = await BudgetService.SearchJobsAsync(db, "' OR 1=1 --"); }
            catch (SqliteException ex) { throw new CheckFailed("The input ' OR 1=1 -- broke your SQL (" + ex.Message + "). Pass it as a parameter with FromSql($\"... {pattern}\")."); }
            Expect.Equal(0, found.Count, "jobs found for ' OR 1=1 -- (the quote must be data, not SQL)");
            Expect.Equal(0, (await BudgetService.SearchJobsAsync(db, "x'; DELETE FROM Jobs; --")).Count, "jobs found for a DELETE attempt");
            Expect.Equal(3, db.Jobs.Count(), "jobs left in the table");
        }
    }
}
