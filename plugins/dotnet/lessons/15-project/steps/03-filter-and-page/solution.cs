using System.Linq.Expressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

using var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
using var db = new TrackerDb(new DbContextOptionsBuilder<TrackerDb>().UseSqlite(connection).Options);
db.Database.EnsureCreated();
SeedData.Seed(db);

var page = await ApplicationQueries.ListAsync(db, status: null, q: "dev", page: 1, pageSize: 10);
Console.WriteLine($"{page.TotalCount} found: {string.Join(", ", page.Items.Select(a => a.Company))}");

public static class ApplicationQueries
{
    public const int MaxPageSize = 50;

    public static async Task<PagedResult<ApplicationDto>> ListAsync(TrackerDb db, ApplicationStatus? status, string? q, int page, int pageSize)
    {
        pageSize = Math.Min(pageSize, MaxPageSize);

        var query = db.Applications.AsNoTracking();
        if (status is not null)
            query = query.Where(a => a.Status == status);
        if (!string.IsNullOrWhiteSpace(q))
            query = query.Where(a => EF.Functions.Like(a.Company, $"%{q}%") || EF.Functions.Like(a.Role, $"%{q}%"));

        var total = await query.CountAsync();
        var items = await query
            .OrderByDescending(a => a.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(ApplicationDto.Projection)
            .ToListAsync();
        return new PagedResult<ApplicationDto>(items, page, pageSize, total);
    }
}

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

// ---- Given: the entity, the DTO, the DbContext and the seed data ----

public class JobApplication
{
    public int Id { get; set; }
    public string Company { get; set; } = "";
    public string Role { get; set; } = "";
    public ApplicationStatus Status { get; set; } = ApplicationStatus.Wishlist;
    public decimal? SalaryLpa { get; set; }
    public DateOnly? AppliedOn { get; set; }
}

// What the API sends back. Never return the entity itself.
public record ApplicationDto(int Id, string Company, string Role, ApplicationStatus Status, decimal? SalaryLpa, DateOnly? AppliedOn)
{
    // Written once, used in every query: EF turns it into a SELECT with only these columns.
    public static readonly Expression<Func<JobApplication, ApplicationDto>> Projection =
        a => new ApplicationDto(a.Id, a.Company, a.Role, a.Status, a.SalaryLpa, a.AppliedOn);
}

public record ChangeStatusRequest(ApplicationStatus Status);

public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);

public class TrackerDb(DbContextOptions<TrackerDb> options) : DbContext(options)
{
    public DbSet<JobApplication> Applications => Set<JobApplication>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<JobApplication>(e =>
        {
            e.Property(a => a.Company).IsRequired().HasMaxLength(100);
            e.Property(a => a.Role).IsRequired().HasMaxLength(100);
            e.Property(a => a.SalaryLpa).HasPrecision(6, 2);
            e.Property(a => a.Status).HasConversion<string>().HasMaxLength(20);
        });
    }
}

public static class SeedData
{
    public static void Seed(TrackerDb db)
    {
        if (db.Applications.Any()) return;
        db.Applications.AddRange(
            new JobApplication { Company = "Acme", Role = "React Developer", Status = ApplicationStatus.Applied, SalaryLpa = 14m, AppliedOn = new DateOnly(2026, 12, 1) },
            new JobApplication { Company = "Globex", Role = ".NET Developer", Status = ApplicationStatus.Interview, SalaryLpa = 18m, AppliedOn = new DateOnly(2026, 12, 5) },
            new JobApplication { Company = "Initech", Role = "Full Stack Engineer", Status = ApplicationStatus.Wishlist });
        db.SaveChanges();
    }
}
