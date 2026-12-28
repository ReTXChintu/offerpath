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
    [Check("PriceOrNullAsync returns the price when it is fast enough")]
    public async Task Fast()
    {
        Expect.Equal<decimal?>(4m, await Prices.PriceOrNullAsync(new FakeApi(10), "MSFT", TimeSpan.FromSeconds(2)), "PriceOrNullAsync with a 10 ms API and a 2 s timeout");
    }

    [Check("PriceOrNullAsync gives up after the timeout and returns null")]
    public async Task Slow()
    {
        var sw = Stopwatch.StartNew();
        var r = await Prices.PriceOrNullAsync(new FakeApi(2500), "MSFT", TimeSpan.FromMilliseconds(100));
        sw.Stop();
        Expect.Equal<decimal?>(null, r, "PriceOrNullAsync with a 2.5 s API and a 100 ms timeout");
        Expect.True(sw.ElapsedMilliseconds < 1500, $"It took {sw.ElapsedMilliseconds} ms. Pass the token of a CancellationTokenSource(timeout) to GetPriceAsync, so the call stops.");
    }
}
