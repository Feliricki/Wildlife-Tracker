#if DEBUG
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WildlifeTrackerAPI.Constants;

namespace WildlifeTrackerAPI.Tests;

[Collection(AppHostCollection.Name)]
public class TokenLoggingTests(DummyDataFactory factory) : IClassFixture<DummyDataFactory>
{
    public class Startup;

    [Theory]
    [InlineData(5)]
    [InlineData(-60)]
    public async Task IsAdminDoesNotPrintTheToken(int lifetimeMinutes)
    {
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var token = TestTokens.Create(
            factory.Services.GetRequiredService<IConfiguration>(),
            RoleNames.Administrator,
            TimeSpan.FromMinutes(lifetimeMinutes));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var original = Console.Out;
        var captured = new StringWriter();
        Console.SetOut(TextWriter.Synchronized(captured));
        try
        {
            using var response = await client.GetAsync("/api/Account/IsAdmin");
            response.EnsureSuccessStatusCode();
        }
        finally
        {
            Console.SetOut(original);
        }

        Assert.DoesNotContain(token, captured.ToString());
    }
}
#endif
