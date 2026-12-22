#if DEBUG
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DummyData;
using WildlifeTrackerAPI.Services;

namespace WildlifeTrackerAPI.Tests;

public sealed class CacheMemoryFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
    }
}

// What anonymous callers can make the server remember is bounded in bytes.
[Collection(AppHostCollection.Name)]
public sealed class CacheMemoryTests : IDisposable
{
    public class Startup;

    private readonly CacheMemoryFactory _factory = new();
    private readonly HttpClient _client;

    public CacheMemoryTests() =>
        _client = _factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    public void Dispose() => _factory.Dispose();

    [Fact]
    public async Task StreamsAreNotKeptInMemory()
    {
        var study = DummyCatalog.Studies[0];
        await using var connection = new HubConnectionBuilder()
            .WithUrl("https://localhost/api/MoveBank-Hub", options =>
            {
                options.HttpMessageHandlerFactory = _ => _factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        await connection.StartAsync();

        var request = new TrackRequest
        {
            StudyId = study.Id,
            LocalIdentifiers = study.Animals.Select(animal => animal.Name).ToList(),
            Options = new TrackOptions { EventProfile = "EURING_01" },
        };
        var chunks = 0;
        await foreach (var _ in connection.StreamAsync<byte[]>("StreamTracks", request)) chunks++;

        Assert.True(chunks > 0);
        // The events themselves are not kept. All that may be is the short list of a study's optional columns.
        Assert.True(Statistics().CurrentEstimatedSize < 1024, $"Cached {Statistics().CurrentEstimatedSize} bytes.");
    }

    [Fact]
    public async Task SearchesAreChargedForTheirSize()
    {
        const int searches = 20, length = 4000;
        for (var i = 0; i < searches; i++)
        {
            var query = new string((char)('a' + i), length);
            await _client.GetStringAsync($"/api/MoveBank/GetStudies?filterColumn=name&filterQuery={query}");
        }

        Assert.True(Statistics().CurrentEstimatedSize >= searches * length);
        Assert.True(_factory.Services.GetRequiredService<IOptions<MemoryCacheOptions>>().Value.SizeLimit >= 16 * 1024 * 1024);
    }

    [Fact]
    public async Task CacheStaysWithinItsLimit()
    {
        const long limit = 100_000;
        using var memory = new MemoryCache(new MemoryCacheOptions { SizeLimit = limit, TrackStatistics = true });
        var cache = new ApiCachingService(memory);

        for (var i = 0; i < 1000; i++)
        {
            await cache.GetOrCreateAsync($"key-{i}", () => Task.FromResult(new string('x', 5000)));
        }

        var statistics = memory.GetCurrentStatistics()!;
        Assert.InRange(statistics.CurrentEntryCount, 1, limit / 10_000);
        Assert.InRange(statistics.CurrentEstimatedSize!.Value, 10_000, limit);
    }

    private MemoryCacheStatistics Statistics() =>
        ((MemoryCache)_factory.Services.GetRequiredService<IMemoryCache>()).GetCurrentStatistics()!;
}
#endif
