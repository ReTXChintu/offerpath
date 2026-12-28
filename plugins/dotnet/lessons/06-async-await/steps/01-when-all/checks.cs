using System.Diagnostics;
using Lab;
namespace LabChecks;

class FakeApi(int delayMs) : IPriceApi
{
    public int Calls;
    public async Task<decimal> GetPriceAsync(string symbol, CancellationToken ct)
    {
        Interlocked.Increment(ref Calls);
        await Task.Delay(delayMs, ct);
        return symbol.Length;
    }
}

public class Checks
{
    [Check("TotalAsync sums all prices")]
    public async Task Sum()
    {
        var total = await Prices.TotalAsync(new FakeApi(10), new[] { "A", "BB", "CCC" }, CancellationToken.None);
        Expect.Equal(6m, total, "TotalAsync for A, BB, CCC (prices 1 + 2 + 3)");
    }

    [Check("TotalAsync runs the calls in parallel")]
    public async Task Parallel()
    {
        var api = new FakeApi(300);
        var sw = Stopwatch.StartNew();
        await Prices.TotalAsync(api, new[] { "A", "B", "C", "D", "E" }, CancellationToken.None);
        sw.Stop();
        Expect.Equal(5, api.Calls, "the number of API calls");
        Expect.True(sw.ElapsedMilliseconds < 900, $"5 calls of 300 ms took {sw.ElapsedMilliseconds} ms. One after another takes 1500 ms; in parallel about 300 ms. Start all the tasks, then await Task.WhenAll.");
    }
}
