#if DEBUG
using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WildlifeTrackerAPI.Constants;

namespace WildlifeTrackerAPI.Tests;

public sealed class SecretExposureFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.UseSetting("DefaultUser:Username", "seeded");
        builder.UseSetting("DefaultUser:Email", "seeded@example.com");
        builder.UseSetting("DefaultUser:Password", "Seeded-password-1");
    }
}

// No role is allowed to read server credentials over HTTP.
[Collection(AppHostCollection.Name)]
public class SecretExposureTests(SecretExposureFactory factory) : IClassFixture<SecretExposureFactory>
{
    public class Startup;

    [Theory]
    [InlineData("/api/Secrets/GetSecret", RoleNames.Administrator)]
    [InlineData("/api/Secrets/GetSecret", RoleNames.Moderator)]
    [InlineData("/api/MoveBank/GetToken", RoleNames.Administrator)]
    [InlineData("/api/MoveBank/GetToken", RoleNames.Moderator)]
    public async Task CredentialEndpointsDoNotExist(string url, string role)
    {
        using var response = await Send(HttpMethod.Get, url, role);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task CreatingUsersDoesNotReturnTheirHashes()
    {
        using var response = await Send(HttpMethod.Post, "/api/Admin/CreateDefaultUsers", RoleNames.Moderator);
        var body = await response.Content.ReadAsStringAsync();

        Assert.True(response.IsSuccessStatusCode, body);
        Assert.Contains("seeded", body);
        Assert.DoesNotContain("passwordHash", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("securityStamp", body, StringComparison.OrdinalIgnoreCase);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string role)
    {
        var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestTokens.Create(factory.Services.GetRequiredService<IConfiguration>(), role));
        return await client.SendAsync(request);
    }
}
#endif
