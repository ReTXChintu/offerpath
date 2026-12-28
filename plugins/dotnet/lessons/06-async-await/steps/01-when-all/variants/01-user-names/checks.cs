using System.Diagnostics;
using Lab;
namespace LabChecks;

class FakeUsers(int delayMs) : IUserApi
{
    public int Calls;
    public async Task<string> GetNameAsync(int id, CancellationToken ct)
    {
        Interlocked.Increment(ref Calls);
        await Task.Delay(delayMs - id * 20, ct);   // later ids answer sooner
        return "u" + id;
    }
}

public class Checks
{
    [Check("NamesAsync keeps the order of the ids")]
    public async Task Order()
    {
        var names = await Users.NamesAsync(new FakeUsers(100), new[] { 1, 4, 2 }, CancellationToken.None);
        Expect.Seq(new[] { "u1", "u4", "u2" }, names, "NamesAsync for ids 1, 4, 2", "Task.WhenAll returns the results in the order of the tasks, not in the order they finish.");
    }

    [Check("NamesAsync runs the calls in parallel")]
    public async Task Parallel()
    {
        var api = new FakeUsers(300);
        var sw = Stopwatch.StartNew();
        await Users.NamesAsync(api, new[] { 1, 2, 3, 4, 5 }, CancellationToken.None);
        sw.Stop();
        Expect.Equal(5, api.Calls, "the number of API calls");
        Expect.True(sw.ElapsedMilliseconds < 900, $"5 calls of about 300 ms took {sw.ElapsedMilliseconds} ms. Start all the tasks, then await Task.WhenAll.");
    }
}
