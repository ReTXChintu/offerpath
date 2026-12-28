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
    // 60 applications: ids 1..60; every 3rd is an Interview, the rest Applied; companies "Co1".."Co60",
    // roles ".NET Developer" for even ids and "QA Engineer" for odd ids.
    static (TrackerDb db, CommandCounter counter, SqliteConnection conn) NewDb()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var counter = new CommandCounter();
        var db = new TrackerDb(new DbContextOptionsBuilder<TrackerDb>().UseSqlite(conn).AddInterceptors(counter).Options);
        db.Database.EnsureCreated();
        for (var i = 1; i <= 60; i++)
            db.Applications.Add(new JobApplication
            {
                Company = "Co" + i,
                Role = i % 2 == 0 ? ".NET Developer" : "QA Engineer",
                Status = i % 3 == 0 ? ApplicationStatus.Interview : ApplicationStatus.Applied,
            });
        db.SaveChanges();
        db.ChangeTracker.Clear();
        counter.Sql.Clear();
        return (db, counter, conn);
    }

    [Check("Newest first, one page, with the total")]
    public async Task Page()
    {
        var (db, _, conn) = NewDb();
        using (conn) using (db)
        {
            var r = await ApplicationQueries.ListAsync(db, null, null, 2, 5);
            Expect.Seq(new[] { 55, 54, 53, 52, 51 }, r.Items.Select(a => a.Id), "the ids on page 2 of 5 (newest first)", "Order by Id descending, then Skip the earlier pages and Take one page.");
            Expect.Equal(60, r.TotalCount, "TotalCount (all matching rows, not just this page)");
            Expect.Equal(2, r.Page, "Page");
        }
    }

    [Check("A pageSize above 50 is cut to 50")]
    public async Task Clamp()
    {
        var (db, _, conn) = NewDb();
        using (conn) using (db)
        {
            var r = await ApplicationQueries.ListAsync(db, null, null, 1, 999);
            Expect.Equal(50, r.Items.Count, "items for pageSize 999");
            Expect.Equal(50, r.PageSize, "the PageSize in the result (the size really used)");
        }
    }

    [Check("status and q filter, and TotalCount counts the matches")]
    public async Task Filters()
    {
        var (db, _, conn) = NewDb();
        using (conn) using (db)
        {
            var interviews = await ApplicationQueries.ListAsync(db, ApplicationStatus.Interview, null, 1, 50);
            Expect.Equal(20, interviews.TotalCount, "TotalCount for status Interview");
            Expect.True(interviews.Items.All(a => a.Status == ApplicationStatus.Interview), "Every item for status=Interview must be an Interview.");
            var net = await ApplicationQueries.ListAsync(db, null, ".net", 1, 50);
            Expect.Equal(30, net.TotalCount, "TotalCount for q=.net (the role contains it, any case)");
            var both = await ApplicationQueries.ListAsync(db, ApplicationStatus.Interview, "Co6", 1, 50);
            Expect.Seq(new[] { 60, 6 }, both.Items.Select(a => a.Id), "the ids for status=Interview and q=Co6");
        }
    }

    [Check("Two SQL queries, nothing tracked")]
    public async Task Efficient()
    {
        var (db, counter, conn) = NewDb();
        using (conn) using (db)
        {
            await ApplicationQueries.ListAsync(db, null, null, 1, 10);
            Expect.Equal(2, counter.Sql.Count, "SQL queries sent (a COUNT and one page)", "Don't load the whole table: CountAsync, then Skip/Take/Select before ToListAsync.");
            Expect.Equal(0, db.ChangeTracker.Entries().Count(), "entities tracked", "Use AsNoTracking and the projection.");
            Expect.True(!counter.Sql[^1].Contains("\"CreatedAt\"") && counter.Sql[^1].Contains("LIMIT"), $"The page query should use LIMIT (Skip/Take in SQL). It was: {counter.Sql[^1]}");
        }
    }
}
