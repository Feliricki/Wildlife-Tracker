#if DEBUG
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using WildlifeTrackerAPI.Attributes;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DummyData;
using WildlifeTrackerAPI.Middleware;

namespace WildlifeTrackerAPI.Tests;

public class TrackRequestValidationTests
{
    public class Startup;

    private static TrackRequest Valid() => new()
    {
        StudyId = 1,
        LocalIdentifiers = ["a", "b"],
        SensorType = "GPS",
        GeometryType = "linestring",
        Options = new TrackOptions { EventProfile = "EURING_01" },
    };

    [Fact]
    public void WhatTheFrontendSendsIsAccepted() => Assert.Null(TrackRequestValidatorAttribute.Validate(Valid()));

    [Theory]
    [InlineData("linestring")]
    [InlineData("LineString")]
    [InlineData("point")]
    public void KnownGeometryTypesAreAccepted(string geometry)
    {
        var request = Valid();
        request.GeometryType = geometry;

        Assert.Null(TrackRequestValidatorAttribute.Validate(request));
    }

    [Fact]
    public void UnknownGeometryTypeIsRejected()
    {
        var request = Valid();
        request.GeometryType = "polygon";

        Assert.NotNull(TrackRequestValidatorAttribute.Validate(request));
    }

    public static TheoryData<string, Action<TrackRequest>> BadRequests => new()
    {
        { "no identifiers", r => r.LocalIdentifiers = [] },
        { "null identifiers", r => r.LocalIdentifiers = null },
        { "blank identifier", r => r.LocalIdentifiers = ["a", " "] },
        { "too many identifiers", r => r.LocalIdentifiers = [.. Enumerable.Range(0, TrackRequestValidatorAttribute.MaxIndividuals + 1).Select(i => $"animal-{i}")] },
        { "unknown sensor", r => r.SensorType = "not-a-sensor" },
        { "no options", r => r.Options = null! },
        { "no profile", r => r.Options.EventProfile = null },
        { "zero events", r => r.Options.MaxEventsPerIndividual = 0 },
        { "end before start", r => { r.Options.TimestampStart = 20; r.Options.TimestampEnd = 10; } },
    };

    [Theory]
    [MemberData(nameof(BadRequests))]
    public void BadRequestsAreRejected(string _, Action<TrackRequest> spoil)
    {
        var request = Valid();
        spoil(request);

        Assert.NotNull(TrackRequestValidatorAttribute.Validate(request));
    }

    [Fact]
    public void EveryAnimalNeedsNoListAndHasNoLimit()
    {
        var request = Valid();
        request.AllIndividuals = true;
        request.LocalIdentifiers = [.. Enumerable.Range(0, TrackRequestValidatorAttribute.MaxIndividuals * 5).Select(i => $"animal-{i}")];
        Assert.Null(TrackRequestValidatorAttribute.Validate(request));

        request.LocalIdentifiers = null;
        Assert.Null(TrackRequestValidatorAttribute.Validate(request));
    }

    [Fact]
    public void ThePermittedNumberOfIndividualsIsAccepted()
    {
        var request = Valid();
        request.LocalIdentifiers = [.. Enumerable.Range(0, TrackRequestValidatorAttribute.MaxIndividuals).Select(i => $"animal-{i}")];

        Assert.Null(TrackRequestValidatorAttribute.Validate(request));
    }
}

public class ExceptionHandlerMiddlewareTests
{
    public class Startup;

    private sealed class FakeEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private static async Task<(int Status, string ContentType, string Body)> Run(string environment)
    {
        var middleware = new ExceptionHandlerMiddleware(
            _ => throw new InvalidOperationException("SELECT * FROM Secrets -- connection failed"),
            NullLogger<ExceptionHandlerMiddleware>.Instance,
            new FakeEnvironment(environment));
        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        context.Response.Body.Position = 0;
        return (context.Response.StatusCode, context.Response.ContentType!, await new StreamReader(context.Response.Body).ReadToEndAsync());
    }

    [Fact]
    public async Task ProductionDoesNotRevealTheMessage()
    {
        var (status, contentType, body) = await Run(Environments.Production);

        Assert.Equal(500, status);
        Assert.StartsWith("application/problem+json", contentType);
        Assert.DoesNotContain("SELECT", body);
        Assert.Contains("traceId", body);
    }

    [Fact]
    public async Task DevelopmentShowsTheMessage()
    {
        var (_, _, body) = await Run(Environments.Development);

        Assert.Contains("SELECT", body);
    }
}

[Collection(AppHostCollection.Name)]
public class HardeningEndpointTests(DummyDataFactory factory) : IClassFixture<DummyDataFactory>
{
    public class Startup;

    private HttpClient CreateClient() => factory.CreateClient(
        new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    private HttpClient ClientWithToken(string role, TimeSpan lifetime)
    {
        var client = CreateClient();
        var token = TestTokens.Create(factory.Services.GetRequiredService<IConfiguration>(), role, lifetime);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    [Fact]
    public async Task HubRejectsAnInvalidRequest()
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
            StudyId = DummyCatalog.DenseClusterId,
            LocalIdentifiers = [],
            Options = new TrackOptions { EventProfile = "EURING_01" },
        };

        var error = await Assert.ThrowsAsync<HubException>(async () =>
        {
            await foreach (var _ in connection.StreamAsync<byte[]>("StreamTracks", request)) { }
        });
        Assert.Contains("individual", error.Message);
    }

    [Fact]
    public async Task RegisterIsNotAnEndpoint()
    {
        using var client = CreateClient();

        using var response = await client.PostAsJsonAsync("/api/Account/Register", new { });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task IsAdminIsTrueForAnAdministrator()
    {
        using var client = ClientWithToken(RoleNames.Administrator, TimeSpan.FromMinutes(5));

        Assert.True(await client.GetFromJsonAsync<bool>("/api/Account/IsAdmin"));
    }

    [Fact]
    public async Task IsAdminIsFalseForAModerator()
    {
        using var client = ClientWithToken(RoleNames.Moderator, TimeSpan.FromMinutes(5));

        Assert.False(await client.GetFromJsonAsync<bool>("/api/Account/IsAdmin"));
    }

    [Fact]
    public async Task IsAdminIsFalseWithoutAToken()
    {
        using var client = CreateClient();

        Assert.False(await client.GetFromJsonAsync<bool>("/api/Account/IsAdmin"));
    }

    [Fact]
    public async Task IsAdminIsFalseForAnExpiredToken()
    {
        using var client = ClientWithToken(RoleNames.Administrator, TimeSpan.FromMinutes(-60));

        Assert.False(await client.GetFromJsonAsync<bool>("/api/Account/IsAdmin"));
    }
}
#endif
