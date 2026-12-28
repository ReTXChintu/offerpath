using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOptions<JobBoardOptions>()
    .BindConfiguration(JobBoardOptions.Section)
    .ValidateDataAnnotations()
    .ValidateOnStart();

var app = builder.Build();

// Reading a raw value works, but it is a string and nothing validates it:
app.MapGet("/settings/raw", (IConfiguration config) => new { pageSize = config["JobBoard:PageSize"] });

app.MapGet("/settings", (IOptions<JobBoardOptions> options) => new
{
    options.Value.SiteName,
    options.Value.PageSize,
    options.Value.SupportEmail,
});

app.Run();

public class JobBoardOptions
{
    public const string Section = "JobBoard";

    [Required]
    public string SiteName { get; set; } = "";

    [Range(1, 100)]
    public int PageSize { get; set; }

    [Required, EmailAddress]
    public string SupportEmail { get; set; } = "";
}
