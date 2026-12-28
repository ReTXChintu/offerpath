Console.WriteLine(People.DisplayName(new User("Asha Rao", "Ash")));
Console.WriteLine(People.DisplayName(null));

public record User(string FullName, string? Nickname);

public static class People
{
    public static string DisplayName(User? user) => user?.Nickname ?? user?.FullName ?? "Guest";
}
