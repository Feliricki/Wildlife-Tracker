using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using CsvHelper;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;

namespace WildlifeTrackerAPI.DummyData;

// Stands in for movebank.org at the HTTP level, so MoveBankService's URL building and parsing
// still run. It never forwards a request; anything it doesn't know gets a 501.
public class FakeMoveBankHandler : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        var query = QueryHelpers.ParseQuery(uri.Query);
        var entity = Value(query, "entity_type");
        var study = long.TryParse(Value(query, "study_id"), out var id) ? DummyCatalog.Find(id) : null;

        var content = uri.Segments[^1] switch
        {
            "json" or "json-auth" => EntityJson(entity, study),
            "direct-read" when entity == "event" => EventCsv(query, study, cancellationToken),
            "direct-read" when entity == "study_attribute" => StudyAttributeCsv(study),
            "direct-read" => EntityJson(entity, study),
            _ => null,
        };

        var response = content is null
            ? new HttpResponseMessage(HttpStatusCode.NotImplemented)
            {
                Content = new StringContent($"Dummy data mode has no response for {uri.AbsolutePath} ({entity})."),
            }
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        response.RequestMessage = request;

        return Task.FromResult(response);
    }

    private static HttpContent? EntityJson(string? entity, DummyStudy? study)
    {
        object[]? entities = entity switch
        {
            "study" => study is null ? [] : [new StudyJsonDTO { Id = study.Id, Name = study.Name, SensorTypeIds = "GPS" }],
            "individual" => study?.Animals
                .Select(animal => new IndividualJsonDTO
                {
                    Id = animal.Id,
                    LocalIdentifier = animal.Name,
                    TaxonCanonicalName = study.Taxon,
                    Sex = animal.Id % 3 == 0 ? null : animal.Id % 2 == 0 ? "f" : "m",
                    NickName = animal.Id % 4 == 0 ? $"Nick {animal.Id % 100}" : null,
                    TimeStampStart = study.StartOf(animal).ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture),
                    TimeStampEnd = study.EndOf(animal).ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture),
                    NumberOfEvents = animal.FixCount,
                    NumberOfDeployments = animal.Id % 6 == 0 ? 2 : 1,
                    // A few animals die: some on their last day, some midway while the tag keeps reporting.
                    MortalityDate = animal.Id % 5 == 0 ? study.EndOf(animal).ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture)
                        : animal.Id % 7 == 0 ? (study.StartOf(animal) + (study.EndOf(animal) - study.StartOf(animal)) * 0.6).ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture)
                        : null,
                    // Only some studies record where; the rest leave it to the last fix before the date.
                    MortalityLatitude = animal.Id % 5 == 0 && study.Id % 2 == 0 ? (study.Route[^1].Latitude + 0.02).ToString(System.Globalization.CultureInfo.InvariantCulture) : null,
                    MortalityLongitude = animal.Id % 5 == 0 && study.Id % 2 == 0 ? (study.Route[^1].Longitude + 0.02).ToString(System.Globalization.CultureInfo.InvariantCulture) : null,
                    MortalityType = animal.Id % 5 == 0 ? "predation" : animal.Id % 7 == 0 ? "disease" : null,
                    // Like the real thing, most of these are missing for some animals and for some studies altogether.
                    GroupId = animal.Id % 3 == 0 ? null : animal.Id % 2 == 0 ? "Flock A" : "Flock B",
                    BirthHatchLatitude = animal.Id % 4 == 0 ? null : (study.Route[0].Latitude + 0.05).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    BirthHatchLongitude = animal.Id % 4 == 0 ? null : (study.Route[0].Longitude - 0.05).ToString(System.Globalization.CultureInfo.InvariantCulture),
                })
                .ToArray<object>() ?? [],
            "deployment" => study?.Animals
                .Select(animal => new DeploymentJsonDTO
                {
                    Id = animal.Id * 10,
                    IndividualId = animal.Id.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    LocalIdentifier = $"{animal.Name}-{animal.TagName}",
                    AnimalLifeStage = animal.Id % 5 == 0 ? null : (animal.Id % 3 == 0 ? "juvenile" : animal.Id % 3 == 1 ? "adult" : "subadult"),
                    AnimalReproductiveCondition = animal.Id % 2 == 0 ? "breeding" : animal.Id % 7 == 0 ? null : "non-breeding",
                    AnimalMass = (20 + animal.Id % 9).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    DeployOnLatitude = (study.Route[0].Latitude + 0.01 * (animal.Id % 4)).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    DeployOnLongitude = (study.Route[0].Longitude + 0.01 * (animal.Id % 3)).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    DeployOnTimestamp = study.StartOf(animal).ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture),
                })
                .ToArray<object>() ?? [],
            "tag" => study?.Animals
                .Select(animal => new TagJsonDTO { Id = animal.TagId, LocalIdentifier = animal.TagName })
                .ToArray<object>() ?? [],
            _ => null,
        };

        return entities is null
            ? null
            : new StringContent(JsonSerializer.Serialize(entities), Encoding.UTF8, "application/json");
    }

    /// <summary>Some dummy studies record the tag's speed and altitude, the others don't, like real ones.</summary>
    private static bool RecordsMotion(DummyStudy? study) => study is not null && study.Id % 2 == 1;

    private static HttpContent StudyAttributeCsv(DummyStudy? study) =>
        new StringContent(RecordsMotion(study)
            ? "id,name,short_name\n1,Timestamp,timestamp\n2,Ground speed,ground_speed\n3,Height above ellipsoid,height_above_ellipsoid\n"
            : "id,name,short_name\n1,Timestamp,timestamp\n", Encoding.UTF8, "text/csv");

    private static HttpContent EventCsv(
        Dictionary<string, StringValues> query,
        DummyStudy? study,
        CancellationToken cancellationToken)
    {
        var requested = Value(query, "individual_local_identifier")?.Split(',').ToHashSet();
        var profile = Value(query, "event_reduction_profile");
        int? maxEvents = int.TryParse(Value(query, "max_events_per_individual"), out var max) ? max : null;

        var buffer = new MemoryStream();
        using (var writer = new StreamWriter(buffer, new UTF8Encoding(false), leaveOpen: true))
        using (var csv = new CsvWriter(writer, CultureInfo.InvariantCulture))
        {
            // The attributes MoveBankService.DirectRequestEvents asks for.
            csv.WriteField("individual_local_identifier");
            csv.WriteField("tag_local_identifier");
            csv.WriteField("timestamp");
            csv.WriteField("location_long");
            csv.WriteField("location_lat");
            csv.WriteField("individual_taxon_canonical_name");
            var motion = RecordsMotion(study) && (Value(query, "attributes")?.Contains("height_above_ellipsoid") ?? false);
            if (motion)
            {
                csv.WriteField("ground_speed");
                csv.WriteField("height_above_ellipsoid");
            }
            csv.NextRecord();

            foreach (var animal in study?.Animals ?? [])
            {
                if (requested is not null && !requested.Contains(animal.Name)) continue;
                cancellationToken.ThrowIfCancellationRequested();

                var fixes = EventReduction.Apply(profile, TrackGenerator.Generate(study!, animal).ToList());
                if (maxEvents is { } limit) fixes = fixes.TakeLast(limit);

                var row = 0;
                foreach (var fix in fixes)
                {
                    row++;
                    csv.WriteField(animal.Name);
                    csv.WriteField(animal.TagName);
                    csv.WriteField(fix.Timestamp.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture));
                    csv.WriteField(fix.Position.Longitude.ToString("F5", CultureInfo.InvariantCulture));
                    csv.WriteField(fix.Position.Latitude.ToString("F5", CultureInfo.InvariantCulture));
                    csv.WriteField(study!.Taxon);
                    if (motion)
                    {
                        // Smooth, repeatable values: speed swings between walking and flight pace, altitude climbs and falls.
                        csv.WriteField((8 + 7 * Math.Sin(row / 9.0 + animal.Id)).ToString("F2", CultureInfo.InvariantCulture));
                        csv.WriteField((900 + 800 * Math.Sin(row / 15.0 + animal.Id)).ToString("F1", CultureInfo.InvariantCulture));
                    }
                    csv.NextRecord();
                }
            }
        }

        buffer.Position = 0;
        return new StreamContent(buffer);
    }

    private static string? Value(Dictionary<string, StringValues> query, string key) =>
        query.TryGetValue(key, out var value) ? value.ToString() : null;
}
