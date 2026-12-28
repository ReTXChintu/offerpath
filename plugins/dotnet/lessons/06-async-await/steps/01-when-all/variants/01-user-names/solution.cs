var names = await Users.NamesAsync(new SlowUserApi(), [3, 1, 2], CancellationToken.None);
Console.WriteLine(string.Join(", ", names));

public static class Users
{
    public static async Task<List<string>> NamesAsync(IUserApi api, IEnumerable<int> ids, CancellationToken ct)
    {
        var names = await Task.WhenAll(ids.Select(id => api.GetNameAsync(id, ct)));
        return names.ToList();
    }
}

public interface IUserApi
{
    Task<string> GetNameAsync(int id, CancellationToken ct);
}

public class SlowUserApi : IUserApi
{
    public async Task<string> GetNameAsync(int id, CancellationToken ct)
    {
        await Task.Delay(200, ct);         // pretend this is a network call
        return "user" + id;
    }
}
