Console.WriteLine(await Prices.PriceOrNullAsync(new SlowPriceApi(), "MSFT", TimeSpan.FromMilliseconds(50)) ?? -1);

public static class Prices
{
    public static async Task<decimal?> PriceOrNullAsync(IPriceApi api, string symbol, TimeSpan timeout)
    {
        // TODO: give up after timeout and return null
        return await api.GetPriceAsync(symbol, CancellationToken.None);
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
