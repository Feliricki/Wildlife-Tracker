using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.Services;

namespace WildlifeTrackerAPI.Tests;

public class MoveBankClientTests
{
    public class Startup;

    private sealed class NoToken : IMoveBankTokenProvider
    {
        public Task<ApiTokenResultDTO?> GetApiToken() => Task.FromResult<ApiTokenResultDTO?>(null);
    }

    private sealed class RecordingHandler : HttpMessageHandler
    {
        public Uri? Requested { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requested = request.RequestUri;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("") });
        }
    }

    private static async Task<string> RequestedQuery(TrackOptions options)
    {
        var handler = new RecordingHandler();
        var client = new MoveBankClient(
            new HttpClient(handler) { BaseAddress = new Uri("https://movebank.test/") },
            new NoToken(),
            NullLogger<MoveBankClient>.Instance);

        await client.RequestEvents(new TrackRequest { StudyId = 1, LocalIdentifiers = ["a"], Options = options });

        return handler.Requested!.Query;
    }

    [Theory]
    [InlineData(1000L, 2000L)]
    [InlineData(1000L, null)]
    [InlineData(null, null)]
    public async Task TheRangeIsLeftToTheHub(long? start, long? end)
    {
        var query = await RequestedQuery(new TrackOptions { EventProfile = "EURING_01", TimestampStart = start, TimestampEnd = end });

        Assert.DoesNotContain("timestamp_", query);
    }

    [Fact]
    public async Task TheEventProfileAndAnimalsAreSent()
    {
        var query = await RequestedQuery(new TrackOptions { EventProfile = "EURING_02" });

        Assert.Contains("event_reduction_profile=EURING_02", query);
        Assert.Contains("individual_local_identifier=a", query);
    }

    [Fact]
    public async Task ExtraAttributesAreAskedForAfterTheBasicOnes()
    {
        var handler = new RecordingHandler();
        var client = new MoveBankClient(
            new HttpClient(handler) { BaseAddress = new Uri("https://movebank.test/") }, new NoToken(), NullLogger<MoveBankClient>.Instance);

        await client.RequestEvents(
            new TrackRequest { StudyId = 1, LocalIdentifiers = ["a"], Options = new TrackOptions { EventProfile = "EURING_01" } },
            ["ground_speed", "height_above_ellipsoid"]);

        var query = Uri.UnescapeDataString(handler.Requested!.Query);
        Assert.Contains("individual_taxon_canonical_name,ground_speed,height_above_ellipsoid", query);
    }

    [Fact]
    public async Task EveryAnimalIsRequestedWithoutNamingAny()
    {
        var handler = new RecordingHandler();
        var client = new MoveBankClient(
            new HttpClient(handler) { BaseAddress = new Uri("https://movebank.test/") }, new NoToken(), NullLogger<MoveBankClient>.Instance);

        await client.RequestEvents(new TrackRequest
        {
            StudyId = 1, AllIndividuals = true, LocalIdentifiers = ["a", "b"], Options = new TrackOptions { EventProfile = "EURING_01" },
        });

        Assert.DoesNotContain("individual_local_identifier=", handler.Requested!.Query);
    }
}
