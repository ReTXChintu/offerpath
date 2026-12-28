using Lab;
using S = OrderStatus;
namespace LabChecks;

public class Checks
{
    static readonly HashSet<(S, S)> Allowed = new()
    {
        (S.Pending, S.Paid), (S.Pending, S.Cancelled),
        (S.Paid, S.Shipped), (S.Paid, S.Cancelled),
        (S.Shipped, S.Delivered),
    };

    static void Move(S from, S to, bool expected) =>
        Expect.Equal(expected, OrderRules.CanMove(from, to), $"CanMove({from}, {to})");

    [Check("Staying on the same status is allowed")]
    public void Same()
    {
        foreach (var s in Enum.GetValues<S>()) Move(s, s, true);
    }

    [Check("The allowed moves are allowed")]
    public void Yes()
    {
        foreach (var (from, to) in Allowed) Move(from, to, true);
    }

    [Check("Everything else is refused (Delivered and Cancelled are final)")]
    public void No()
    {
        foreach (var from in Enum.GetValues<S>())
            foreach (var to in Enum.GetValues<S>())
                if (from != to && !Allowed.Contains((from, to)))
                    Move(from, to, false);
    }
}
