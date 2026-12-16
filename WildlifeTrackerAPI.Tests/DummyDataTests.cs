#if DEBUG
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MessagePack;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;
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
            .SelectMany(chunk => chunk.Feature)
            .SelectMany(feature => feature.Geometry.Coordinates)
            .Select(position => position[0])
            .ToList();

        Assert.All(longitudes, longitude => Assert.InRange(longitude, -180, 180));
        Assert.Contains(longitudes, longitude => longitude > 170);
        Assert.Contains(longitudes, longitude => longitude < -170);
    }

    [Fact]
    public async Task TooltipShowsWhereTheSegmentStarts()
    {
        var segment = (await StreamAllAnimals(DummyCatalog.LongMigrationId))[0].Feature[0];
        var from = segment.Properties.Content.Split("<h5>To:</h5>")[0];

        Assert.Contains($"longitude: {(float)segment.Geometry.Coordinates[0][0]}<", from);
    }

    private async Task<List<LineStringFeatures>> StreamAllAnimals(long studyId)
    {
        await using var connection = new HubConnectionBuilder()
            .WithUrl("https://localhost/api/MoveBank-Hub", options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        await connection.StartAsync();

        var request = new EventRequest
        {
            StudyId = studyId,
            LocalIdentifiers = DummyCatalog.Find(studyId)!.Animals.Select(animal => animal.Name).ToList(),
            SensorType = "GPS",
            GeometryType = "linestring",
            Options = new EventOptions { EventProfile = "EURING_01" },
        };

        var chunks = new List<LineStringFeatures>();
        await foreach (var bytes in connection.StreamAsync<byte[]>("StreamEvents", request))
        {
            chunks.Add(MessagePackSerializer.Deserialize<LineStringFeatures>(bytes));
        }
        return chunks;
    }
}
#endif
