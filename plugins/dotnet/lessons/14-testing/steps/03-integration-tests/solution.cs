using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

public class JobsApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public JobsApiTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    private async Task<Job> CreateJobAsync(string title = "React Developer", string company = "Acme")
    {
        var response = await _client.PostAsJsonAsync("/api/jobs", new { title, company });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<Job>())!;
    }

    [Fact]
    public async Task GetAll_ReturnsOk()
    {
        var response = await _client.GetAsync("/api/jobs");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Post_ValidJob_Returns201WithLocationAndBody()
    {
        var response = await _client.PostAsJsonAsync("/api/jobs", new { title = ".NET Developer", company = "Globex" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var job = await response.Content.ReadFromJsonAsync<Job>();
        Assert.NotNull(job);
        Assert.Equal(".NET Developer", job!.Title);
        Assert.Equal("Globex", job.Company);
        Assert.Equal($"/api/jobs/{job.Id}", response.Headers.Location?.ToString());
    }

    [Fact]
    public async Task Post_EmptyTitle_Returns400()
    {
        var response = await _client.PostAsJsonAsync("/api/jobs", new { title = "", company = "Acme" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Get_ExistingAndMissing()
    {
        var job = await CreateJobAsync();

        var found = await _client.GetAsync($"/api/jobs/{job.Id}");
        Assert.Equal(HttpStatusCode.OK, found.StatusCode);
        Assert.Equal("Acme", (await found.Content.ReadFromJsonAsync<Job>())!.Company);

        var missing = await _client.GetAsync("/api/jobs/999999");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Fact]
    public async Task Delete_RemovesJob()
    {
        var job = await CreateJobAsync();

        var deleted = await _client.DeleteAsync($"/api/jobs/{job.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        var after = await _client.GetAsync($"/api/jobs/{job.Id}");
        Assert.Equal(HttpStatusCode.NotFound, after.StatusCode);
    }
}
