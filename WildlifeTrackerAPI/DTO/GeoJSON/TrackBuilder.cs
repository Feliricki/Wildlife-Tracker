using WildlifeTrackerAPI.DTO.MoveBankAttributes.DirectReadRecords;
using WildlifeTrackerAPI.DTO.MoveBankAttributes.JsonDTOs;

namespace WildlifeTrackerAPI.DTO.GeoJSON;

public record EventRecordGroup
{
    public string? IndividualLocalIdentifier { get; set; }

    public IEnumerable<EventRecord>? Records { get; set; }
}

public record LineStringGroup
{
    public string IndividualLocalIdentifier { get; set; } = default!;
    public IEnumerable<Feature<LineStringProperties, LineStringGeometry>> Features { get; set; } = [];
}

/// <summary>Turns one animal's recorded events into line segments, one per pair of consecutive events.</summary>
public static class TrackBuilder
{
    public static LineStringGroup ToLineStringGroup(EventRecordGroup group) => new()
    {
        Features = ToLineStringFeatures(group),
        IndividualLocalIdentifier = group.IndividualLocalIdentifier ?? "N/A",
    };

    public static IEnumerable<Feature<LineStringProperties, LineStringGeometry>> ToLineStringFeatures(EventRecordGroup group)
    {
        if (group.IndividualLocalIdentifier is null || group.Records is null)
        {
            yield break;
        }

        var localIdentifier = group.IndividualLocalIdentifier;

        LocationJsonDTO? previous = null;
        double runningDistanceKm = 0;
        foreach (var record in group.Records.OrderBy(r => r.Timestamp))
        {
            if (record.LocationLat is null || record.LocationLong is null
                || record.Timestamp is null || record.IndividualLocalIdentifier is null)
            {
                throw new InvalidOperationException("Record had null fields");
            }

            var current = ToLocation(record.Timestamp.Value, record.LocationLat.Value, record.LocationLong.Value);
            if (previous is not null)
            {
                var distanceKm = HelperFunctions.Haversine(
                    previous.LocationLong, previous.LocationLat, current.LocationLong, current.LocationLat);
                runningDistanceKm += distanceKm;

                yield return CreateFeature(
                    previous, current,
                    LineStringProperties.Create(previous, current, localIdentifier, distanceKm, runningDistanceKm));
            }
            previous = current;
        }
    }

    private static Feature<LineStringProperties, LineStringGeometry> CreateFeature(
        LocationJsonDTO from, LocationJsonDTO to, LineStringProperties properties) => new()
    {
        Type = "Feature",
        Geometry = new LineStringGeometry(
            "LineString",
            [[from.LocationLong, from.LocationLat], [to.LocationLong, to.LocationLat]]),
        Properties = properties,
    };

    private static LocationJsonDTO ToLocation(DateTime timestamp, float latitude, float longitude) => new()
    {
        LocationLat = latitude,
        LocationLong = longitude,
        Timestamp = new DateTimeOffset(timestamp).ToUnixTimeMilliseconds(),
    };
}
