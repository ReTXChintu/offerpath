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

    [Check("ListAsync returns the right rows")]
    public async Task ListRows()
    {
        var (db, _, conn) = NewDb();
        using (conn) using (db)
        {
            var rows = await JobQueries.ListAsync(db);
            Expect.Seq(new[] { ".NET Developer", "Backend Engineer", "Data Engineer", "Full Stack Engineer", "React Developer" }, rows.Select(r => r.Title), "titles (ordered by Title)");
            var fs = rows.First(r => r.Title == "Full Stack Engineer");
            Expect.Equal("Acme", fs.Company, "Company of Full Stack Engineer");
            Expect.Equal(3, fs.SkillCount, "SkillCount of Full Stack Engineer");
        }
    }

    [Check("ListAsync sends ONE SQL query (no N+1)")]
    public async Task ListOneQuery()
    {
        var (db, counter, conn) = NewDb();
        using (conn) using (db)
        {
            await JobQueries.ListAsync(db);
            Expect.Equal(1, counter.Sql.Count, "SQL queries sent by ListAsync", "Use one Select(...) projection instead of loading the company and skills per job.");
            Expect.Equal(0, db.ChangeTracker.Entries().Count(), "entities tracked after ListAsync (a projection into a record tracks nothing)");
        }
    }
}
