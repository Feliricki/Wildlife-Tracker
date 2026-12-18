#if DEBUG
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using CsvHelper;
using Mapster;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Tests;

// The dummy data host, with a MoveBank whose list of studies each test sets.
public sealed class StudyUpdateFactory : WebApplicationFactory<Hubs.MoveBankHub>
{
    public string Feed { get; set; } = "";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataSource", "Fake");
        builder.ConfigureTestServices(services => services.ConfigureHttpClientDefaults(client =>
            client.ConfigurePrimaryHttpMessageHandler(() => new StudyListMoveBank(this))));
    }

    private sealed class StudyListMoveBank(StudyUpdateFactory owner) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage { Content = new StringContent(owner.Feed) });
    }
}

// What MoveBank says now decides what is public, not what it said when the study was first imported.
[Collection(AppHostCollection.Name)]
public sealed class StudyUpdateTests : IDisposable
{
    public class Startup;

    private const long StudyId = 600_001;

    private readonly StudyUpdateFactory _factory = new();
    private readonly HttpClient _client;

    public StudyUpdateTests()
    {
        _client = _factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

        Db(context =>
        {
            // The CSV writer and the import use different date formats, and dates aren't under test.
            foreach (var study in context.Studies)
            {
                study.GoPublicDate = study.TimeStampFirstDeployedLocation = study.TimeStampLastDeployedLocation = null;
                study.ICanSeeData = true;
                study.SensorTypeIds = "GPS";
            }
            context.Studies.Add(new Studies
            {
                Id = StudyId,
                Name = "Before",
                LicenseType = "CC_0",
                SensorTypeIds = "GPS",
                ICanSeeData = true,
                IHaveDownloadAccess = true,
            });
            return context.SaveChanges();
        });
    }

    public void Dispose() => _factory.Dispose();

    [Fact]
    public async Task ChangedFieldsAreSaved()
    {
        await UpdateWith(records => Target(records).Name = "After");

        Assert.Equal("After", Stored()!.Name);
    }

    [Theory]
    [InlineData("CUSTOM")]
    [InlineData("")]
    [InlineData("CC_BY_NC_SA")] // Longer than the column.
    [InlineData("CC_0      X")] // Would become CC_0 if cut to the column's length.
    public async Task RestrictedLicenseStopsBeingPublic(string license)
    {
        Assert.Equal(HttpStatusCode.OK, await GetStudy()); // Also puts the public answer in the cache.
        Assert.Contains(StudyId.ToString(), await _client.GetStringAsync("/api/MoveBank/GetAllStudies"));

        await UpdateWith(records => Target(records).LicenseType = license);

        Assert.True(Stored()!.LicenseType.Length <= 10);
        Assert.Equal(HttpStatusCode.Unauthorized, await GetStudy());
        Assert.DoesNotContain(StudyId.ToString(), await _client.GetStringAsync("/api/MoveBank/GetAllStudies"));
    }

    [Fact]
    public async Task StudyThatBecomesOpenBecomesPublic()
    {
        await UpdateWith(records => Target(records).LicenseType = "CUSTOM");
        await UpdateWith(records => Target(records).LicenseType = "CC_BY");

        Assert.Equal(HttpStatusCode.OK, await GetStudy());
    }

    public enum Loss { DownloadAccess, Visibility, LocationSensor, Name, Absent }

    [Theory]
    [InlineData(Loss.DownloadAccess)]
    [InlineData(Loss.Visibility)]
    [InlineData(Loss.LocationSensor)]
    [InlineData(Loss.Name)]
    [InlineData(Loss.Absent)]
    public async Task StudyThatNoLongerQualifiesIsHiddenButKept(Loss loss)
    {
        var result = await UpdateWith(records =>
        {
            var target = Target(records);
            switch (loss)
            {
                case Loss.DownloadAccess: target.IHaveDownloadAccess = false; break;
                case Loss.Visibility: target.ICanSeeData = false; break;
                case Loss.LocationSensor: target.SensorTypeIds = "Acceleration"; break;
                case Loss.Name: target.Name = ""; break;
                case Loss.Absent: records.Remove(target); break;
            }
        });

        Assert.Equal(1, result.GetProperty("rowsRemoved").GetInt32());
        Assert.NotNull(Stored());
        Assert.Equal(HttpStatusCode.Unauthorized, await GetStudy());
    }

    [Fact]
    public async Task HiddenStudyComesBackWhenItQualifiesAgain()
    {
        await UpdateWith(records => records.Remove(Target(records)));
        await UpdateWith(records =>
        {
            Target(records).IHaveDownloadAccess = true;
        });

        Assert.Equal(HttpStatusCode.OK, await GetStudy());
    }

    [Fact]
    public async Task NewStudyIsAdded()
    {
        const long newId = 600_002;
        var result = await UpdateWith(records =>
        {
            var added = Target(records).Adapt<StudiesRecord>();
            added.Id = newId;
            added.Name = new string('n', 250); // Longer than the column.
            records.Add(added);
        });

        Assert.Equal(1, result.GetProperty("rowsAdded").GetInt32());
        Assert.Equal(200, Db(context => context.Studies.Single(study => study.Id == newId).Name.Length));
    }

    [Fact]
    public async Task RepeatingAnUpdateChangesNothing()
    {
        await UpdateWith(_ => { });
        var result = await UpdateWith(_ => { });

        foreach (var count in new[] { "rowsAdded", "rowsUpdated", "rowsRemoved", "rowsSkipped" })
        {
            Assert.Equal(0, result.GetProperty(count).GetInt32());
        }
    }

    public enum BadFeed { Empty, HeaderOnly, NoLicenseColumn, MostLoseAccess, AllLoseLicense }

    [Theory]
    [InlineData(BadFeed.Empty)]
    [InlineData(BadFeed.HeaderOnly)]
    [InlineData(BadFeed.NoLicenseColumn)]
    [InlineData(BadFeed.MostLoseAccess)]
    [InlineData(BadFeed.AllLoseLicense)]
    public async Task SuspectFeedChangesNothing(BadFeed kind)
    {
        var before = Snapshot();
        var records = Records();
        Target(records).Name = "Must not be saved";
        if (kind == BadFeed.MostLoseAccess) records.ForEach(record => record.IHaveDownloadAccess = false);
        if (kind == BadFeed.AllLoseLicense) records.ForEach(record => record.LicenseType = "");
        if (kind == BadFeed.HeaderOnly) records.Clear();

        _factory.Feed = kind switch
        {
            BadFeed.Empty => "",
            BadFeed.NoLicenseColumn => Csv(records).Replace("license_type", "something_else"),
            _ => Csv(records),
        };
        using var response = await PostUpdate();

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(before, Snapshot());
    }

    private async Task<JsonElement> UpdateWith(Action<List<StudiesRecord>> change)
    {
        var records = Records();
        change(records);
        _factory.Feed = Csv(records);

        using var response = await PostUpdate();
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, body);
        return JsonDocument.Parse(body).RootElement.Clone();
    }

    private Task<HttpResponseMessage> PostUpdate()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/Seed/UpdateStudies");
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestTokens.Create(_factory.Services.GetRequiredService<IConfiguration>(), RoleNames.Administrator));
        return _client.SendAsync(request);
    }

    private async Task<HttpStatusCode> GetStudy()
    {
        using var response = await _client.GetAsync($"/api/MoveBank/GetStudy?studyId={StudyId}");
        return response.StatusCode;
    }

    private static StudiesRecord Target(List<StudiesRecord> records) => records.Single(record => record.Id == StudyId);

    private List<StudiesRecord> Records() =>
        Db(context => context.Studies.AsNoTracking().ToList()).Select(study => study.Adapt<StudiesRecord>()).ToList();

    private Studies? Stored() => Db(context => context.Studies.AsNoTracking().SingleOrDefault(study => study.Id == StudyId));

    private string Snapshot() =>
        Db(context => JsonSerializer.Serialize(context.Studies.AsNoTracking().OrderBy(study => study.Id).ToList()));

    private T Db<T>(Func<ApplicationDbContext, T> use)
    {
        using var scope = _factory.Services.CreateScope();
        return use(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
    }

    private static string Csv(IEnumerable<StudiesRecord> records)
    {
        using var writer = new StringWriter();
        using (var csv = new CsvWriter(writer, CultureInfo.InvariantCulture))
        {
            csv.WriteRecords(records);
        }
        return writer.ToString();
    }
}
#endif
