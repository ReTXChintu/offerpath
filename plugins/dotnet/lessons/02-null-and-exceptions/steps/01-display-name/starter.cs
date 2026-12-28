Console.WriteLine(People.DisplayName(new User("Asha Rao", "Ash")));
Console.WriteLine(People.DisplayName(null));

public record User(string FullName, string? Nickname);

public static class People
{
    // TODO: the nickname, else the full name, else "Guest" (user can be null)
    public static string DisplayName(User? user) => "";
}
