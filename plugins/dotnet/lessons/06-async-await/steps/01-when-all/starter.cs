var sw = System.Diagnostics.Stopwatch.StartNew();
var total = await Prices.TotalAsync(new SlowPriceApi(), ["MSFT", "AAPL", "TCS"], CancellationToken.None);
Console.WriteLine($"Total {total} in {sw.ElapsedMilliseconds} ms");

public static class Prices
{
    public static async Task<decimal> TotalAsync(IPriceApi api, IEnumerable<string> symbols, CancellationToken ct)
    {
        // TODO: this awaits one call after another. Run them in parallel.
        decimal total = 0;
        foreach (var s in symbols)
            total += await api.GetPriceAsync(s, ct);
        return total;
    }
}

public interface IPriceApi
{
    Task<decimal> GetPriceAsync(string symbol, CancellationToken ct);
}

public class SlowPriceApi : IPriceApi
{
    public async Task<decimal> GetPriceAsync(string symbol, CancellationToken ct)
    {
        await Task.Delay(200, ct);         // pretend this is a network call
        return symbol.Length * 100m;
    }
}
