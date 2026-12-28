var names = await Users.NamesAsync(new SlowUserApi(), [3, 1, 2], CancellationToken.None);
Console.WriteLine(string.Join(", ", names));

public static class Users
{
    public static async Task<List<string>> NamesAsync(IUserApi api, IEnumerable<int> ids, CancellationToken ct)
    {
        // TODO: this awaits one call after another. Run them in parallel and keep the order.
        var names = new List<string>();
        foreach (var id in ids)
            names.Add(await api.GetNameAsync(id, ct));
        return names;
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
