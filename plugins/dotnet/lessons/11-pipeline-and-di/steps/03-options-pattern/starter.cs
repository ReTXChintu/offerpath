using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
// TODO: register JobBoardOptions with the options pattern

var app = builder.Build();

// Reading a raw value works, but it is a string and nothing validates it:
app.MapGet("/settings/raw", (IConfiguration config) => new { pageSize = config["JobBoard:PageSize"] });

// TODO: GET /settings from IOptions<JobBoardOptions>

app.Run();

public class JobBoardOptions
{
    // TODO: validation attributes
    public string SiteName { get; set; } = "";
    public int PageSize { get; set; }
    public string SupportEmail { get; set; } = "";
}
