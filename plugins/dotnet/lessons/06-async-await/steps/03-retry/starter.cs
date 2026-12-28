var tries = 0;
var answer = await Retry.RetryAsync(async () =>
{
    await Task.Delay(10);
    if (++tries < 3) throw new HttpRequestException("flaky");
    return "ok after " + tries;
}, 5);
Console.WriteLine(answer);

public static class Retry
{
    public static async Task<T> RetryAsync<T>(Func<Task<T>> action, int attempts)
    {
        // TODO: try up to attempts times; the last failure's exception comes out
        return await action();
    }
}
