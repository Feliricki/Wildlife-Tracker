#if DEBUG
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Tests;

// The dummy data host, reached directly from the address each request names.
public sealed class LoginFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    public const string PeerHeader = "Test-Peer";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.ConfigureTestServices(services => services.AddSingleton<IStartupFilter, PeerAddress>());
    }

    // TestServer has no socket, so it has no remote address.
    private sealed class PeerAddress : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(context.Request.Headers[PeerHeader].ToString());
                return following(context);
            });
            next(app);
        };
    }
}

[Collection(AppHostCollection.Name)]
public sealed class LoginProtectionTests : IDisposable
{
    public class Startup;

    private const string UserName = "tester";
    private const string Email = "tester@example.com";
    private const string RightPassword = "Right-password-1";
    private const string WrongPassword = "Wrong-password-1";
    private const int FailuresBeforeLockout = 10;
    private const int RequestsPerMinute = 10;

    private readonly LoginFactory _factory = new();
    private readonly HttpClient _client;
    private int _lastAddress;

    public LoginProtectionTests()
    {
        _client = _factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

        using var scope = _factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var created = users.CreateAsync(new ApplicationUser { UserName = UserName, Email = Email }, RightPassword);
        Assert.True(created.GetAwaiter().GetResult().Succeeded);
    }

    public void Dispose() => _factory.Dispose();

    [Theory]
    [InlineData(UserName)]
    [InlineData(Email)]
    public async Task RightPasswordLogsIn(string name)
    {
        using var response = await Login(name, RightPassword);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task UnknownUserWrongPasswordAndLockedAccountLookTheSame()
    {
        var unknown = await Body(Login("nobody", WrongPassword));
        var wrong = await Body(Login(UserName, WrongPassword));
        await Fail(FailuresBeforeLockout);
        var locked = await Body(Login(UserName, RightPassword));

        Assert.Equal(unknown, wrong);
        Assert.Equal(unknown, locked);
    }

    [Fact]
    public async Task RepeatedFailuresLockTheAccountFromEveryAddress()
    {
        await Fail(FailuresBeforeLockout);

        using var response = await Login(UserName, RightPassword);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task NameAndEmailShareOneCount()
    {
        await Fail(FailuresBeforeLockout / 2, UserName);
        await Fail(FailuresBeforeLockout / 2, Email);

        using var response = await Login(UserName, RightPassword);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task LastAllowedAttemptCanSucceedAndResetsTheCount()
    {
        for (var round = 0; round < 2; round++)
        {
            await Fail(FailuresBeforeLockout - 1);
            using var response = await Login(UserName, RightPassword);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        using var after = await Login(UserName, RightPassword);
        Assert.Equal(HttpStatusCode.OK, after.StatusCode);
    }

    [Fact]
    public async Task LockoutExpires()
    {
        await Fail(FailuresBeforeLockout);
        using (var scope = _factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = (await users.FindByNameAsync(UserName))!;
            Assert.True(await users.IsLockedOutAsync(user));
            await users.SetLockoutEndDateAsync(user, DateTimeOffset.UtcNow.AddSeconds(-1));
        }

        using var response = await Login(UserName, RightPassword);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("203.0.113.7")]
    [InlineData("::ffff:203.0.113.7")]
    public async Task EachAddressIsRateLimited(string address)
    {
        await UseUpLimit(_ => (address, null));

        using var blocked = await Login("nobody", WrongPassword, address);
        using var other = await Login("nobody", WrongPassword, "203.0.113.8");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Contains("\"message\"", await blocked.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, other.StatusCode);
    }

    [Fact]
    public async Task AnIPv6SubnetCountsAsOneAddress()
    {
        await UseUpLimit(i => ($"2001:db8:1:2::{i + 1:x}", null));

        using var blocked = await Login("nobody", WrongPassword, "2001:db8:1:2:ffff::1");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task ClientsBehindTheLocalProxyAreLimitedSeparately()
    {
        await UseUpLimit(_ => ("127.0.0.1", "198.51.100.1"));

        using var blocked = await Login("nobody", WrongPassword, "127.0.0.1", "198.51.100.1");
        using var other = await Login("nobody", WrongPassword, "127.0.0.1", "198.51.100.2");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, other.StatusCode);
    }

    [Fact]
    public async Task ForwardedAddressFromARemoteClientIsIgnored()
    {
        await UseUpLimit(i => ("203.0.113.9", $"198.51.100.{i + 1}"));

        using var blocked = await Login("nobody", WrongPassword, "203.0.113.9", "198.51.100.200");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task AddressPrependedByTheClientIsIgnored()
    {
        await UseUpLimit(i => ("127.0.0.1", $"192.0.2.{i + 1}, 198.51.100.50"));

        using var blocked = await Login("nobody", WrongPassword, "127.0.0.1", "192.0.2.200, 198.51.100.50");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    private async Task UseUpLimit(Func<int, (string Peer, string? Forwarded)> client)
    {
        for (var i = 0; i < RequestsPerMinute; i++)
        {
            var (peer, forwarded) = client(i);
            using var response = await Login("nobody", WrongPassword, peer, forwarded);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
    }

    private async Task Fail(int times, string name = UserName)
    {
        for (var i = 0; i < times; i++)
        {
            using var response = await Login(name, WrongPassword);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
    }

    private static async Task<string> Body(Task<HttpResponseMessage> request)
    {
        using var response = await request;
        return $"{(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}";
    }

    // A new address each time unless one is given, so that only lockout applies.
    private Task<HttpResponseMessage> Login(string name, string password, string? peer = null, string? forwarded = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/Account/Login")
        {
            Content = JsonContent.Create(new { userName = name, password }),
        };
        request.Headers.Add(LoginFactory.PeerHeader, peer ?? $"10.0.0.{Interlocked.Increment(ref _lastAddress)}");
        if (forwarded is not null) request.Headers.Add("X-Forwarded-For", forwarded);
        return _client.SendAsync(request);
    }
}
#endif
