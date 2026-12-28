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
    // TODO: a tuple switch following the rules table
    public static bool CanMove(ApplicationStatus from, ApplicationStatus to) => true;
}
