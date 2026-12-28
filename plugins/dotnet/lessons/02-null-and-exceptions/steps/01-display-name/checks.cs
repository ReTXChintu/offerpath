using Lab;
namespace LabChecks;

public class Checks
{
    [Check("A nickname wins")]
    public void Nick() => Expect.Equal("Ash", People.DisplayName(new User("Asha Rao", "Ash")), "DisplayName(Asha Rao, nickname Ash)");

    [Check("No nickname: the full name")]
    public void Full() => Expect.Equal("Asha Rao", People.DisplayName(new User("Asha Rao", null)), "DisplayName(Asha Rao, no nickname)");

    [Check("A null user is \"Guest\"")]
    public void Guest() => Expect.Equal("Guest", People.DisplayName(null), "DisplayName(null)", "Read the properties with ?. so a null user gives null, then fall back with ??.");
}
