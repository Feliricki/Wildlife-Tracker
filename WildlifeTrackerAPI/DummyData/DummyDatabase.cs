using Microsoft.Data.Sqlite;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.DummyData;

public record DummyDatabaseOptions(string ConnectionString);

// A shared in-memory database lives only as long as one connection to it is open.
public sealed class DummyDatabase(
    DummyDatabaseOptions options,
    IServiceScopeFactory scopeFactory,
    ILogger<DummyDatabase> logger) : IHostedService, IDisposable
{
    private readonly SqliteConnection _keepAlive = new(options.ConnectionString);

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await _keepAlive.OpenAsync(cancellationToken);

        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        // Not Migrate(): the migrations are specific to SQL Server.
        await context.Database.EnsureCreatedAsync(cancellationToken);
        context.Studies.AddRange(DummyCatalog.Studies.Select(study => study.ToEntity()));
        await context.SaveChangesAsync(cancellationToken);

        logger.LogWarning(
            "DUMMY DATA MODE: serving {Count} generated studies. MoveBank, AWS and SQL Server are not used.",
            DummyCatalog.Studies.Count);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public void Dispose() => _keepAlive.Dispose();
}
