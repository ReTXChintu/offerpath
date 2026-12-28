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
        for (var i = 1; i < attempts; i++)
        {
            try
            {
                return await action();
            }
            catch (Exception)
            {
                // try again
            }
        }
        return await action(); // the last attempt: let its exception out
    }
}
