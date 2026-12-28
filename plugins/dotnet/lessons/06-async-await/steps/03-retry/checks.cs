using Lab;
namespace LabChecks;

public class Checks
{
    [Check("RetryAsync returns the first success")]
    public async Task Retries()
    {
        var calls = 0;
        var r = await Retry.RetryAsync(async () =>
        {
            await Task.Yield();
            calls++;
            if (calls < 3) throw new HttpRequestException("flaky");
            return "ok";
        }, 5);
        Expect.Equal("ok", r, "the result");
        Expect.Equal(3, calls, "the calls (2 failures, then a success)");
    }

    [Check("A first success is not called again")]
    public async Task Once()
    {
        var calls = 0;
        await Retry.RetryAsync(() => { calls++; return Task.FromResult(1); }, 4);
        Expect.Equal(1, calls, "calls when the first attempt works");
    }

    [Check("After the last attempt, its exception comes out")]
    public async Task Fails()
    {
        var calls = 0;
        var ex = await Expect.ThrowsAsync<InvalidOperationException>(() => Retry.RetryAsync<int>(() =>
        {
            calls++;
            throw new InvalidOperationException("fail " + calls);
        }, 3), "RetryAsync with an action that always fails");
        Expect.Equal(3, calls, "the number of attempts");
        Expect.Equal("fail 3", ex.Message, "the exception's message", "It must be the exception of the LAST attempt.");
    }
}
