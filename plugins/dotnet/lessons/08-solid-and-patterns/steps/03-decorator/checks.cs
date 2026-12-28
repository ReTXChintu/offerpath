using Lab;
namespace LabChecks;

public class Checks
{
    [Check("InMemoryJobRepository gives ids 1, 2, 3 and finds jobs")]
    public void Repo()
    {
        var r = new InMemoryJobRepository();
        var a = r.Add(new Job(0, "A"));
        var b = r.Add(new Job(0, "B"));
        Expect.Equal(1, a.Id, "the Id of the first added job");
        Expect.Equal(2, b.Id, "the Id of the second added job");
        Expect.Equal("B", r.GetById(2)?.Title, "GetById(2).Title");
        Expect.Equal<Job?>(null, r.GetById(9), "GetById(9)");
    }

    [Check("Delete removes once, and ids are never reused")]
    public void Delete()
    {
        var r = new InMemoryJobRepository();
        r.Add(new Job(0, "A"));
        r.Add(new Job(0, "B"));
        Expect.Equal(true, r.Delete(1), "Delete(1)");
        Expect.Equal(false, r.Delete(1), "Delete(1) again");
        Expect.Seq(new[] { 2 }, r.GetAll().Select(j => j.Id), "the ids after Delete(1)");
        Expect.Equal(3, r.Add(new Job(0, "C")).Id, "the Id after a delete", "Keep a counter for the next id instead of using the list's count.");
    }

    [Check("LoggingJobRepository passes calls through")]
    public void PassThrough()
    {
        var inner = new InMemoryJobRepository();
        var r = new LoggingJobRepository(inner);
        r.Add(new Job(0, "React Dev"));
        Expect.Equal(1, inner.GetAll().Count, "jobs in the INNER repository after Add", "The decorator must call the repository it wraps.");
        Expect.Equal("React Dev", r.GetById(1)?.Title, "GetById(1) through the decorator");
        Expect.Equal(1, r.GetAll().Count, "GetAll() through the decorator");
    }

    [Check("LoggingJobRepository logs the writes")]
    public void Logs()
    {
        var r = new LoggingJobRepository(new InMemoryJobRepository());
        r.Add(new Job(0, "React Dev"));
        r.Delete(1);
        r.Delete(42);
        Expect.Seq(new[] { "Added 1: React Dev", "Deleted 1" }, r.Log, "the Log", "Log a delete only when it removed something.");
    }
}
