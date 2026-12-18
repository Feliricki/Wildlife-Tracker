using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;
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

    private static async Task<string> RequestedQuery(EventOptions options)
    {
        var handler = new RecordingHandler();
        var client = new MoveBankClient(
            new HttpClient(handler) { BaseAddress = new Uri("https://movebank.test/") },
            new NoToken(),
            NullLogger<MoveBankClient>.Instance);

        await client.RequestEvents(new EventRequest { StudyId = 1, LocalIdentifiers = ["a"], Options = options });

        return handler.Requested!.Query;
    }

    [Fact]
    public async Task ACompleteRangeIsSentUpstream()
    {
        var query = await RequestedQuery(new EventOptions { EventProfile = "EURING_01", TimestampStart = 1000, TimestampEnd = 2000 });

        Assert.Contains("timestamp_start=1000", query);
        Assert.Contains("timestamp_end=2000", query);
    }

    [Theory]
    [InlineData(1000L, null)]
    [InlineData(null, 2000L)]
    [InlineData(null, null)]
    public async Task AnIncompleteRangeIsNotSent(long? start, long? end)
    {
        var query = await RequestedQuery(new EventOptions { EventProfile = "EURING_01", TimestampStart = start, TimestampEnd = end });

        Assert.DoesNotContain("timestamp_", query);
    }

    [Fact]
    public async Task TheEventProfileAndAnimalsAreSent()
    {
        var query = await RequestedQuery(new EventOptions { EventProfile = "EURING_02" });

        Assert.Contains("event_reduction_profile=EURING_02", query);
        Assert.Contains("individual_local_identifier=a", query);
    }
}
