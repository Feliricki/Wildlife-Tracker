#if DEBUG
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MessagePack;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DummyData;
using WildlifeTrackerAPI.Hubs;

namespace WildlifeTrackerAPI.Tests;

public sealed class DummyDataFactory : WebApplicationFactory<MoveBankHub>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
    }
}

// Smoke tests for dummy data mode. They need no secrets, database or network.
[Collection(AppHostCollection.Name)]
public class DummyDataTests(DummyDataFactory factory) : IClassFixture<DummyDataFactory>
{
    // An empty Startup, like the one in TrieTests, to opt out of shared DI setup.
    public class Startup;

    private readonly HttpClient _client = factory.CreateClient(
        new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    [Fact]
    public async Task EveryStudyIsListed()
    {
        var studies = await _client.GetFromJsonAsync<JsonElement>("/api/MoveBank/GetAllStudies");

        Assert.Equal(DummyCatalog.Studies.Count, studies.GetArrayLength());
    }

    [Theory]
    [InlineData("long migration")]
    [InlineData("LONG MIGRATION")]
    public async Task SearchIgnoresCase(string query)
    {
        var result = await _client.GetFromJsonAsync<JsonElement>(
            $"/api/MoveBank/GetStudies?filterColumn=name&filterQuery={Uri.EscapeDataString(query)}");

        Assert.Equal(1, result.GetProperty("totalCount").GetInt32());
    }

    [Theory]
    [InlineData("individual")]
    [InlineData("tag")]
    public async Task AnimalsAreListed(string entity)
    {
        var result = await _client.GetFromJsonAsync<JsonElement>(
            $"/api/MoveBank/GetJsonData?entityType={entity}&studyId={DummyCatalog.DenseClusterId}");

        Assert.Equal(DummyCatalog.Find(DummyCatalog.DenseClusterId)!.Animals.Count, result.GetArrayLength());
    }

    [Fact]
    public async Task ResponsesAreNotCached()
    {
        using var response = await _client.GetAsync("/api/MoveBank/GetAllStudies");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    [Theory]
    [InlineData(DummyCatalog.LongMigrationId, 8 * 365)]
    [InlineData(DummyCatalog.DenseClusterId, 12 * 365)]
    [InlineData(DummyCatalog.AntimeridianId, 6 * 365)]
    [InlineData(DummyCatalog.EmptyTracksId, 1 + 364)]
    [InlineData(DummyCatalog.StressTestId, 100_000)]
    public async Task HubStreamsEveryScenario(long studyId, int expectedSegments)
    {
        var chunks = await StreamAllAnimals(studyId);

        Assert.Equal(expectedSegments, chunks.Sum(chunk => chunk.Count));
    }

    [Fact]
    public async Task TracksAreTheSameOnEveryRequest()
    {
        var first = await StreamAllAnimals(DummyCatalog.LongMigrationId);
        var second = await StreamAllAnimals(DummyCatalog.LongMigrationId);

        Assert.Equal(MessagePackSerializer.Serialize(first), MessagePackSerializer.Serialize(second));
    }

    [Fact]
    public async Task AntimeridianTrackHasBothSigns()
    {
        var longitudes = (await StreamAllAnimals(DummyCatalog.AntimeridianId))
            .SelectMany(chunk => chunk.Features)
            .SelectMany(feature => feature.Geometry.Coordinates)
            .Select(position => position[0])
            .ToList();

        Assert.All(longitudes, longitude => Assert.InRange(longitude, -180, 180));
        Assert.Contains(longitudes, longitude => longitude > 170);
        Assert.Contains(longitudes, longitude => longitude < -170);
    }

    [Fact]
    public async Task SegmentsCarryTheDataTheTooltipNeeds()
    {
        // The client builds the tooltip from these fields, so they must be consistent.
        var segments = (await StreamAllAnimals(DummyCatalog.LongMigrationId))
            .SelectMany(chunk => chunk.Features)
            .ToList();

        Assert.NotEmpty(segments);
        Assert.All(segments, segment =>
        {
            Assert.True(segment.Properties.DestinationTimestamp >= segment.Properties.SourceTimestamp);
            Assert.True(segment.Properties.DistanceKm >= 0);
            Assert.True(segment.Properties.DistanceTravelledKm >= segment.Properties.DistanceKm);
        });
    }

    [Fact]
    public async Task EveryChunkSaysHowManySegmentsTheWholeRequestHas()
    {
        var chunks = await StreamAllAnimals(DummyCatalog.LongMigrationId);

        var received = chunks.Sum(chunk => chunk.Features.Count);
        Assert.NotEmpty(chunks);
        Assert.All(chunks, chunk => Assert.Equal(received, chunk.TotalSegments));
    }

    [Fact]
    public async Task TheRequestedTimeRangeLimitsTheSegments()
    {
        var all = (await StreamAllAnimals(DummyCatalog.LongMigrationId)).SelectMany(c => c.Features).ToList();
        var first = all.Min(s => s.Properties.SourceTimestamp);
        var last = all.Max(s => s.Properties.DestinationTimestamp);
        var middle = first + (last - first) / 2;

        var later = (await StreamAllAnimals(DummyCatalog.LongMigrationId,
            new TrackOptions { EventProfile = "EURING_01", TimestampStart = middle })).SelectMany(c => c.Features).ToList();

        Assert.NotEmpty(later);
        Assert.True(later.Count < all.Count);
        Assert.All(later, s => Assert.True(s.Properties.SourceTimestamp >= middle));

        var empty = await StreamAllAnimals(DummyCatalog.LongMigrationId,
            new TrackOptions { EventProfile = "EURING_01", TimestampStart = last + 1000 });
        Assert.Empty(empty.SelectMany(c => c.Features));
    }

    private async Task<List<TrackChunk>> StreamAllAnimals(long studyId, TrackOptions? options = null)
    {
        await using var connection = new HubConnectionBuilder()
            .WithUrl("https://localhost/api/MoveBank-Hub", options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        await connection.StartAsync();

        var request = new TrackRequest
        {
            StudyId = studyId,
            LocalIdentifiers = DummyCatalog.Find(studyId)!.Animals.Select(animal => animal.Name).ToList(),
            SensorType = "GPS",
            GeometryType = "linestring",
            Options = options ?? new TrackOptions { EventProfile = "EURING_01" },
        };

        var chunks = new List<TrackChunk>();
        await foreach (var bytes in connection.StreamAsync<byte[]>("StreamTracks", request))
        {
            chunks.Add(MessagePackSerializer.Deserialize<TrackChunk>(bytes));
        }
        return chunks;
    }
}
#endif
