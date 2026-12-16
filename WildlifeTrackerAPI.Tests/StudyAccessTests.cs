#if DEBUG
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Tests;

// The dummy data host, with a MoveBank that records every request it gets.
public sealed class StudyAccessFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    private int _moveBankCalls;

    public int MoveBankCalls => Volatile.Read(ref _moveBankCalls);

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.ConfigureTestServices(services => services.ConfigureHttpClientDefaults(client =>
            client.ConfigurePrimaryHttpMessageHandler(() => new RecordingMoveBank(this))));
    }

    private sealed class RecordingMoveBank(StudyAccessFactory owner) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref owner._moveBankCalls);

            var body = request.RequestUri!.AbsolutePath.EndsWith("direct-read")
                ? "individual_local_identifier,timestamp,location_long,location_lat\n"
                  + "A,2024-01-01 00:00:00.000,1,2\n"
                  + "A,2024-01-02 00:00:00.000,3,4\n"
                : """[{"id":1,"local_identifier":"A"}]""";

            return Task.FromResult(new HttpResponseMessage { Content = new StringContent(body) });
        }
    }
}

// Everything that reaches MoveBank on a caller's behalf follows the same rule as GetStudy.
[Collection(AppHostCollection.Name)]
public class StudyAccessTests(StudyAccessFactory factory) : IClassFixture<StudyAccessFactory>
{
    public class Startup;

    public enum Route { Individuals, Tags, StudyEntity, EventData, Hub }

    public enum Caller { Anonymous, Moderator, Admin, ExpiredAdmin, ForgedAdmin }

    public enum Study { CC0, CcBy, CcByNc, Restricted, NoLicense, NoDownloadAccess, Unknown }

    private static long _nextStudyId = 700_000;

    private readonly HttpClient _client = factory.CreateClient(
        new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    public static TheoryData<Route, Caller, Study> Denied()
    {
        var cases = new TheoryData<Route, Caller, Study>();
        foreach (var route in Enum.GetValues<Route>())
        {
            foreach (var caller in new[] { Caller.Anonymous, Caller.Moderator, Caller.ExpiredAdmin, Caller.ForgedAdmin })
            {
                cases.Add(route, caller, Study.Restricted);
            }
            cases.Add(route, Caller.Anonymous, Study.NoLicense);
            cases.Add(route, Caller.Anonymous, Study.NoDownloadAccess);
            cases.Add(route, Caller.Anonymous, Study.Unknown);
            cases.Add(route, Caller.Admin, Study.NoDownloadAccess);
            cases.Add(route, Caller.Admin, Study.Unknown);
        }
        return cases;
    }

    public static TheoryData<Route, Caller, Study> Allowed()
    {
        var cases = new TheoryData<Route, Caller, Study>();
        foreach (var route in Enum.GetValues<Route>())
        {
            cases.Add(route, Caller.Anonymous, Study.CC0);
            cases.Add(route, Caller.Anonymous, Study.CcBy);
            cases.Add(route, Caller.Anonymous, Study.CcByNc);
            cases.Add(route, Caller.ExpiredAdmin, Study.CC0);
            cases.Add(route, Caller.Admin, Study.CC0);
            cases.Add(route, Caller.Admin, Study.Restricted);
        }
        return cases;
    }

    [Theory]
    [MemberData(nameof(Denied))]
    public async Task DeniedRequestsNeverReachMoveBank(Route route, Caller caller, Study study)
    {
        var id = await AddStudy(study);
        var callsBefore = factory.MoveBankCalls;

        Assert.False(await Request(route, caller, id));
        // The call itself can accept a study's license terms, so hiding the response isn't enough.
        Assert.Equal(callsBefore, factory.MoveBankCalls);
    }

    [Theory]
    [MemberData(nameof(Allowed))]
    public async Task AllowedRequestsReachMoveBank(Route route, Caller caller, Study study)
    {
        var id = await AddStudy(study);
        var callsBefore = factory.MoveBankCalls;

        Assert.True(await Request(route, caller, id));
        Assert.True(factory.MoveBankCalls > callsBefore);
    }

    private async Task<long> AddStudy(Study study)
    {
        var id = Interlocked.Increment(ref _nextStudyId);
        if (study == Study.Unknown) return id;

        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        context.Studies.Add(new Studies
        {
            Id = id,
            Name = $"Test {id}",
            IHaveDownloadAccess = study != Study.NoDownloadAccess,
            LicenseType = study switch
            {
                Study.CcBy => "CC_BY",
                Study.CcByNc => "CC_BY_NC",
                Study.Restricted => "CUSTOM",
                Study.NoLicense => "",
                _ => "CC_0",
            },
        });
        await context.SaveChangesAsync();
        return id;
    }

    private string? Token(Caller caller)
    {
        var configuration = factory.Services.GetRequiredService<IConfiguration>();
        return caller switch
        {
            Caller.Moderator => TestTokens.Create(configuration, RoleNames.Moderator),
            Caller.Admin => TestTokens.Create(configuration, RoleNames.Administrator),
            Caller.ExpiredAdmin => TestTokens.Create(configuration, RoleNames.Administrator, TimeSpan.FromHours(-1)),
            Caller.ForgedAdmin => TestTokens.Create(configuration, RoleNames.Administrator, signingKey: new string('x', 64)),
            _ => null,
        };
    }

    // True if the caller got data, false if refused. Any other failure fails the test.
    private async Task<bool> Request(Route route, Caller caller, long studyId)
    {
        var token = Token(caller);
        var events = new EventRequest
        {
            StudyId = studyId,
            LocalIdentifiers = ["A"],
            Options = new EventOptions { EventProfile = "EURING_01" },
        };

        if (route == Route.Hub) return await Stream(events, token);

        using var request = route == Route.EventData
            ? new HttpRequestMessage(HttpMethod.Post, "/api/MoveBank/GetEventData") { Content = JsonContent.Create(events) }
            : new HttpRequestMessage(HttpMethod.Get, $"/api/MoveBank/GetJsonData?entityType={EntityType(route)}&studyId={studyId}");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        using var response = await _client.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.Unauthorized) return false;

        // StudyJsonDTO needs a "name", which the stub omits, so for that route only the status matters.
        if (route != Route.StudyEntity) Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return true;
    }

    private static string EntityType(Route route) => route switch
    {
        Route.Tags => "tag",
        Route.StudyEntity => "study",
        _ => "individual",
    };

    private async Task<bool> Stream(EventRequest events, string? token)
    {
        await using var connection = new HubConnectionBuilder()
            .WithUrl("https://localhost/api/MoveBank-Hub", options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                if (token is not null) options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .Build();
        await connection.StartAsync();

        try
        {
            var chunks = 0;
            await foreach (var _ in connection.StreamAsync<byte[]>("StreamEvents", events)) chunks++;
            return chunks > 0;
        }
        catch (HubException exception) when (exception.Message.Contains("not authorized"))
        {
            return false;
        }
    }
}
#endif
