// A small copy of Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory for the playground.
// Your code is compiled in memory, and the real class needs a .deps.json file on disk, so the lab
// ships this version with the same API for the parts the lessons use:
// CreateClient(), WithWebHostBuilder(...), ConfigureWebHost(...), Services, Server, Dispose().
// In a real test project you add the NuGet package Microsoft.AspNetCore.Mvc.Testing instead;
// the test code stays the same.
using Lab;
using Microsoft.AspNetCore.TestHost;

namespace Microsoft.AspNetCore.Mvc.Testing;

public class WebApplicationFactory<TEntryPoint> : IDisposable, IAsyncDisposable where TEntryPoint : class
{
    readonly WebApplicationFactory<TEntryPoint>? parent;
    readonly Action<IWebHostBuilder>? extra;
    LabApp? app;

    public WebApplicationFactory() { }

    WebApplicationFactory(WebApplicationFactory<TEntryPoint> parent, Action<IWebHostBuilder> extra)
    {
        this.parent = parent;
        this.extra = extra;
    }

    /// <summary>Override to change services or settings for every test that uses this factory.</summary>
    protected virtual void ConfigureWebHost(IWebHostBuilder builder) { }

    void ApplyAll(IWebHostBuilder builder)
    {
        if (parent != null) parent.ApplyAll(builder);
        else ConfigureWebHost(builder);
        extra?.Invoke(builder);
    }

    public WebApplicationFactory<TEntryPoint> WithWebHostBuilder(Action<IWebHostBuilder> configuration) => new(this, configuration);

    LabApp App => app ??= LabHost.StartAsync(typeof(TEntryPoint).Assembly, ApplyAll).GetAwaiter().GetResult();

    public TestServer Server => App.Server;
    public IServiceProvider Services => App.Services;

    public HttpClient CreateClient()
    {
        var c = App.Server.CreateClient();
        c.BaseAddress = new Uri("http://localhost");
        return c;
    }

    public HttpClient CreateDefaultClient(params DelegatingHandler[] handlers) => CreateClient();

    public void Dispose() => DisposeAsync().AsTask().GetAwaiter().GetResult();

    public async ValueTask DisposeAsync()
    {
        if (app != null) await app.DisposeAsync();
        app = null;
        GC.SuppressFinalize(this);
    }
}
