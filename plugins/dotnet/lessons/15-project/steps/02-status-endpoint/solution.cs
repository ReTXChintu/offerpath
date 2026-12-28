using System.Linq.Expressions;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// SQLite in memory: the database lives as long as this open connection.
var connection = new SqliteConnection("DataSource=:memory:");
connection.Open();
builder.Services.AddDbContext<TrackerDb>(o => o.UseSqlite(connection));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<TrackerDb>();
    db.Database.EnsureCreated();
    SeedData.Seed(db);
}

app.MapGet("/api/applications/{id:int}", async (int id, TrackerDb db) =>
    await db.Applications.AsNoTracking().Where(a => a.Id == id).Select(ApplicationDto.Projection).FirstOrDefaultAsync() is { } dto
        ? Results.Ok(dto)
        : Results.NotFound());

app.MapPatch("/api/applications/{id:int}/status", async Task<IResult> (int id, ChangeStatusRequest request, TrackerDb db) =>
{
    var entity = await db.Applications.FindAsync(id);
    if (entity is null) return Results.NotFound();
    if (!StatusRules.CanMove(entity.Status, request.Status))
        return Results.Problem(title: "Status change not allowed",
            detail: $"Cannot move from {entity.Status} to {request.Status}.",
            statusCode: StatusCodes.Status409Conflict);

    entity.Status = request.Status;
    if (request.Status == ApplicationStatus.Applied)
        entity.AppliedOn ??= DateOnly.FromDateTime(DateTime.UtcNow);
    await db.SaveChangesAsync();
    return Results.NoContent();
});

app.Run();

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
