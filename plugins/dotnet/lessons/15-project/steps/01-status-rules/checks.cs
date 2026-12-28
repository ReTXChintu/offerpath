using Lab;
using S = ApplicationStatus;
namespace LabChecks;

public class Checks
{
    static void Move(S from, S to, bool expected) =>
        Expect.Equal(expected, StatusRules.CanMove(from, to), $"CanMove({from}, {to})");

    [Check("Staying on the same status is allowed")]
    public void Same()
    {
        foreach (var s in Enum.GetValues<S>()) Move(s, s, true);
    }

    [Check("The allowed moves are allowed")]
    public void Allowed()
    {
        Move(S.Wishlist, S.Applied, true);
        Move(S.Wishlist, S.Rejected, true);
        Move(S.Applied, S.Interview, true);
        Move(S.Applied, S.Offer, true);
        Move(S.Applied, S.Rejected, true);
        Move(S.Interview, S.Offer, true);
        Move(S.Interview, S.Rejected, true);
    }

    [Check("Everything else is refused (Offer and Rejected are final)")]
    public void Refused()
    {
        var allowed = new HashSet<(S, S)>
        {
            (S.Wishlist, S.Applied), (S.Wishlist, S.Rejected),
            (S.Applied, S.Interview), (S.Applied, S.Offer), (S.Applied, S.Rejected),
            (S.Interview, S.Offer), (S.Interview, S.Rejected),
        };
        foreach (var from in Enum.GetValues<S>())
            foreach (var to in Enum.GetValues<S>())
                if (from != to && !allowed.Contains((from, to)))
                    Move(from, to, false);
    }
}
