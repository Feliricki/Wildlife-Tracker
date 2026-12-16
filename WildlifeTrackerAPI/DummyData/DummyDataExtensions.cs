using System.Security.Cryptography;
using Amazon.SecretsManager;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration.Json;
using Microsoft.Extensions.DependencyInjection.Extensions;
using WildlifeTrackerAPI.Models;
using WildlifeTrackerAPI.Services;

namespace WildlifeTrackerAPI.DummyData;

// Dummy data mode (DataSource=Fake, see the "DummyData" launch profile) runs the real
// controllers, hub and services against generated data. MoveBank, AWS and SQL Server are
// replaced. This folder and its packages are only part of Debug builds.
public static class DummyDataExtensions
{
    // Call before anything reads the configuration.
    public static void AddDummyDataConfiguration(this WebApplicationBuilder builder)
    {
        if (!builder.Environment.IsDevelopment())
        {
            throw new InvalidOperationException("DataSource=Fake is only allowed in the Development environment.");
        }

        IConfigurationBuilder configuration = builder.Configuration;

        // User secrets hold real credentials. Dropping them means this mode can't use one by accident.
        var userSecrets = configuration.Sources
            .OfType<JsonConfigurationSource>()
            .Where(source => source.Path == "secrets.json")
            .ToList();
        userSecrets.ForEach(source => configuration.Sources.Remove(source));

        // What Program.cs requires at startup. Added last, so these also win over environment variables.
        configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["AllowedCORS"] = "https://localhost:4200",
            ["JwtSettings:Issuer"] = "dummy-data",
            ["JwtSettings:Audience"] = "dummy-data",
            ["JwtSettings:SecurityKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)),
            ["AWS:AccessKey"] = "unused",
            ["AWS:SecretKey"] = "unused",
        });
    }

    // Call after the real services are registered, as it replaces some of them.
    public static void UseDummyDataServices(this WebApplicationBuilder builder)
    {
        var services = builder.Services;

        // Applies to every HttpClient from the factory, so no request can fall through to the network.
        services.ConfigureHttpClientDefaults(client =>
            client.ConfigurePrimaryHttpMessageHandler(() => new FakeMoveBankHandler()));

        services.RemoveAll<IAmazonSecretsManager>();
        services.RemoveAll<IMoveBankTokenProvider>();
        services.AddSingleton<IMoveBankTokenProvider, FakeTokenProvider>();

        // In memory: no database file is written, and every start begins from the same seed.
        var database = new DummyDatabaseOptions($"Data Source=dummy-{Guid.NewGuid():N};Mode=Memory;Cache=Shared");
        services.AddSingleton(database);
        services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
        services.RemoveAll<IDbContextOptionsConfiguration<ApplicationDbContext>>();
        services.AddDbContext<ApplicationDbContext>(options => options
            .UseSqlite(database.ConnectionString)
            .AddInterceptors(new CaseInsensitiveSearchInterceptor()));
        services.AddHostedService<DummyDatabase>();

        services.AddTransient<IStartupFilter, NoStoreStartupFilter>();
    }
}
