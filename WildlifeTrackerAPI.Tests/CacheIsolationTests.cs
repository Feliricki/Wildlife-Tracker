#if DEBUG
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Tests;

// The dummy data host, with a MoveBank that answers admins and anonymous users differently.
public sealed class CacheIsolationFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.ConfigureTestServices(services =>
        {
            services.ConfigureHttpClientDefaults(client =>
                client.ConfigurePrimaryHttpMessageHandler(() => new RoleAwareMoveBank()));
            // Dummy mode forces no-store, which would hide the headers under test.
            services.RemoveAll<IStartupFilter>();
        });
    }

    private sealed class RoleAwareMoveBank : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var name = request.RequestUri!.AbsolutePath.EndsWith("json-auth") ? "private" : "public";
            var json = $$"""[{"id":1,"local_identifier":"{{name}}-a"},{"id":2,"local_identifier":"{{name}}-b"}]""";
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

    [Fact]
    public async Task AdminAnimalsAreNotServedToAnonymousUsers()
    {
        var url = AnimalsUrl(NewStudyId());

        Assert.Contains("private-a", await Read(url, admin: true));
        Assert.DoesNotContain("private-a", await Read(url, admin: false));
    }

    [Fact]
    public async Task AnonymousAnimalsAreNotServedToAdmins()
    {
        var url = AnimalsUrl(NewStudyId());

        Assert.Contains("public-a", await Read(url, admin: false));
        Assert.Contains("private-a", await Read(url, admin: true));
    }

    [Fact]
    public async Task RestrictedStudyIsNotServedToAnonymousUsers()
    {
        var id = NewStudyId();
        using (var scope = factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            context.Studies.Add(new Studies { Id = id, Name = "Restricted", LicenseType = "CUSTOM", IHaveDownloadAccess = true });
            await context.SaveChangesAsync();
        }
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
        var url = AnimalsUrl(NewStudyId());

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

    private static long NewStudyId() => Interlocked.Increment(ref _nextStudyId);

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

    private string CreateAdminToken()
    {
        var configuration = factory.Services.GetRequiredService<IConfiguration>();
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(configuration["JwtSettings:SecurityKey"]!));

        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            issuer: configuration["JwtSettings:Issuer"],
            audience: configuration["JwtSettings:Audience"],
            claims: [new Claim(ClaimTypes.Role, RoleNames.Administrator)],
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256)));
    }
}
#endif
