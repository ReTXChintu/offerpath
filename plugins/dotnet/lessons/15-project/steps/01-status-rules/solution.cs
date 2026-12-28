Console.WriteLine(StatusRules.CanMove(ApplicationStatus.Applied, ApplicationStatus.Interview));   // True
Console.WriteLine(StatusRules.CanMove(ApplicationStatus.Rejected, ApplicationStatus.Applied));    // False

public enum ApplicationStatus
{
    Wishlist,
    Applied,
    Interview,
    Offer,
    Rejected,
}

public static class StatusRules
{
    /// <summary>Can an application move from one status to another?</summary>
    public static bool CanMove(ApplicationStatus from, ApplicationStatus to) => (from, to) switch
    {
        _ when from == to => true,
        (ApplicationStatus.Wishlist, ApplicationStatus.Applied or ApplicationStatus.Rejected) => true,
        (ApplicationStatus.Applied, ApplicationStatus.Interview or ApplicationStatus.Offer or ApplicationStatus.Rejected) => true,
        (ApplicationStatus.Interview, ApplicationStatus.Offer or ApplicationStatus.Rejected) => true,
        _ => false,
    };
}
