#if DEBUG
using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Tests;

// The dummy data host, with a MoveBank that counts the requests that reach it.
public sealed class CacheIsolationFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, int> _calls = new();

    /// <summary>How many requests reached MoveBank for a study.</summary>
    public int CallsFor(long studyId) => _calls.GetValueOrDefault(studyId.ToString());

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.ConfigureTestServices(services =>
        {
            services.ConfigureHttpClientDefaults(client =>
                client.ConfigurePrimaryHttpMessageHandler(() => new CountingMoveBank(_calls)));
            // Dummy mode forces no-store, which would hide the headers under test.
            services.RemoveAll<IStartupFilter>();
        });
    }

    private sealed class CountingMoveBank(System.Collections.Concurrent.ConcurrentDictionary<string, int> calls) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var study = System.Web.HttpUtility.ParseQueryString(request.RequestUri!.Query)["study_id"] ?? "";
            calls.AddOrUpdate(study, 1, (_, count) => count + 1);
            var json = """[{"id":1,"local_identifier":"public-a"},{"id":2,"local_identifier":"public-b"}]""";
            return Task.FromResult(new HttpResponseMessage { Content = new StringContent(json) });
        }
    }
}

// One user's cached response must never be served to a user with different permissions.
[Collection(AppHostCollection.Name)]
public class CacheIsolationTests(CacheIsolationFactory factory) : IClassFixture<CacheIsolationFactory>
{
    public class Startup;

    // Every test uses its own study IDs, because they share the server's cache.
    private static long _nextStudyId = 800_000;

    private readonly HttpClient _client = factory.CreateClient(
        new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    // Admins and anonymous users are cached apart: one's answer is never replayed to the other, but each is cached for itself.
    [Fact]
    public async Task EachRoleHasItsOwnCachedAnimals()
    {
        var id = await AddStudy("CC_0");
        var url = AnimalsUrl(id);

        await Read(url, admin: true);
        await Read(url, admin: false);
        Assert.Equal(2, factory.CallsFor(id));

        await Read(url, admin: true);
        await Read(url, admin: false);
        Assert.Equal(2, factory.CallsFor(id));
    }

    [Fact]
    public async Task RestrictedStudyIsNotServedToAnonymousUsers()
    {
        var id = await AddStudy("CUSTOM");
        var url = $"/api/MoveBank/GetStudy?studyId={id}";

        using var asAdmin = await Send(url, admin: true);
        using var asAnonymous = await Send(url, admin: false);

        Assert.Equal(HttpStatusCode.OK, asAdmin.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, asAnonymous.StatusCode);
    }

    [Theory]
    [InlineData("asc", "desc")]
    [InlineData("desc", "asc")]
    public async Task EachSortOrderIsCachedSeparately(string first, string second)
    {
        var url = AnimalsUrl(await AddStudy("CC_0"));

        var firstResult = await Read($"{url}&sortOrder={first}", admin: false);
        var secondResult = await Read($"{url}&sortOrder={second}", admin: false);

        Assert.NotEqual(firstResult, secondResult);
    }

    [Theory]
    [InlineData("GetStudy?studyId=900001")]
    [InlineData("GetStudies")]
    [InlineData("GetAllStudies")]
    [InlineData("GetJsonData?entityType=individual&studyId=900001")]
    public async Task RoleDependentResponsesAreNotPubliclyCacheable(string endpoint)
    {
        using var response = await Send($"/api/MoveBank/{endpoint}", admin: true);

        Assert.True(response.Headers.CacheControl?.Private);
        Assert.False(response.Headers.CacheControl?.Public);
        Assert.Contains("Authorization", response.Headers.Vary);
    }

    private async Task<long> AddStudy(string license)
    {
        var id = Interlocked.Increment(ref _nextStudyId);
        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        context.Studies.Add(new Studies { Id = id, Name = $"Test {id}", LicenseType = license, IHaveDownloadAccess = true });
        await context.SaveChangesAsync();
        return id;
    }

    private static string AnimalsUrl(long studyId) =>
        $"/api/MoveBank/GetJsonData?entityType=individual&studyId={studyId}";

    private async Task<string> Read(string url, bool admin)
    {
        using var response = await Send(url, admin);
        return await response.Content.ReadAsStringAsync();
    }

    private Task<HttpResponseMessage> Send(string url, bool admin)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (admin) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", CreateAdminToken());
        return _client.SendAsync(request);
    }

    private string CreateAdminToken() =>
        TestTokens.Create(factory.Services.GetRequiredService<IConfiguration>(), RoleNames.Administrator);
}
#endif
