using System.Data.Common;
using Lab;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
namespace LabChecks;

class CommandCounter : DbCommandInterceptor
{
    public List<string> Sql = new();
    public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r) { Sql.Add(c.CommandText); return r; }
    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r, CancellationToken ct = default) { Sql.Add(c.CommandText); return ValueTask.FromResult(r); }
    public override InterceptionResult<object> ScalarExecuting(DbCommand c, CommandEventData e, InterceptionResult<object> r) { Sql.Add(c.CommandText); return r; }
    public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<object> r, CancellationToken ct = default) { Sql.Add(c.CommandText); return ValueTask.FromResult(r); }
}

public class Checks
{
    static (JobsDb db, CommandCounter counter, SqliteConnection conn) NewDb()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var counter = new CommandCounter();
        var db = new JobsDb(new DbContextOptionsBuilder<JobsDb>().UseSqlite(conn).AddInterceptors(counter).Options);
        db.Database.EnsureCreated();
        JobsDb.Seed(db);
        counter.Sql.Clear();
        return (db, counter, conn);
    }

    [Check("CompaniesWithJobsAsync: one query, jobs loaded, nothing tracked")]
    public async Task Companies()
    {
        var (db, counter, conn) = NewDb();
        using (conn) using (db)
        {
            var list = await JobQueries.CompaniesWithJobsAsync(db);
            Expect.Seq(new[] { "Acme", "Globex", "Initech" }, list.Select(c => c.Name), "company names (ordered)");
            Expect.Seq(new[] { 2, 1, 2 }, list.Select(c => c.Jobs.Count), "jobs per company (use Include)");
            Expect.Equal(1, counter.Sql.Count, "SQL queries sent");
            Expect.Equal(0, db.ChangeTracker.Entries().Count(), "entities tracked (use AsNoTracking)");
        }
    }

    [Check("RaiseSalariesAsync updates and saves the company's jobs")]
    public async Task Raise()
    {
        var (db, _, conn) = NewDb();
        using (conn) using (db)
        {
            var n = await JobQueries.RaiseSalariesAsync(db, "Initech", 10);
            Expect.Equal(2, n, "jobs changed for Initech");
            db.ChangeTracker.Clear();
            var salaries = db.Jobs.AsNoTracking().Where(j => j.Company.Name == "Initech").OrderBy(j => j.Id).Select(j => j.Salary).ToList();
            Expect.Seq(new[] { 1_760_000m, 1_870_000m }, salaries, "Initech salaries in the database after a 10% raise (did you call SaveChangesAsync?)");
            var acme = db.Jobs.AsNoTracking().Where(j => j.Company.Name == "Acme").OrderBy(j => j.Id).Select(j => j.Salary).ToList();
            Expect.Seq(new[] { 1_400_000m, 2_000_000m }, acme, "Acme salaries (must not change)");
        }
    }
}
