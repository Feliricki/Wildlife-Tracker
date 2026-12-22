using MessagePack;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;
using System.Text.Json.Serialization;

namespace WildlifeTrackerAPI.DTO.GeoJSON;

[MessagePackObject]
public class LineStringProperties()
{
    [Key(0)]
    [JsonPropertyName(name: "sourceTimestamp")]
    public long SourceTimestamp { get; set; }
    [Key(1)]
    [JsonPropertyName(name: "destinationTimestamp")]
    public long DestinationTimestamp { get; set; }
    [Key(2)]
    [JsonPropertyName(name: "distanceKm")]
    public double DistanceKm { get; set; }
    [Key(3)]
    [JsonPropertyName(name: "distanceTravelledKm")]
    public double DistanceTravelledKm { get; set; }
    /// <summary>Metres, null when the study doesn't record it. The average of both ends when both are known.</summary>
    [Key(4)]
    [JsonPropertyName(name: "altitudeM")]
    public double? AltitudeM { get; set; }
    /// <summary>The tag's ground speed in metres per second, null when not recorded.</summary>
    [Key(5)]
    [JsonPropertyName(name: "groundSpeedMs")]
    public double? GroundSpeedMs { get; set; }

    public static LineStringProperties Create(
        LocationJsonDTO prevLocation,
        LocationJsonDTO curLocation,
        double currentDistanceKilometers,
        double totalDistanceKilometers)
    {
        return new LineStringProperties()
        {
            SourceTimestamp = prevLocation.Timestamp,
            DestinationTimestamp = curLocation.Timestamp,
            DistanceKm = currentDistanceKilometers,
            DistanceTravelledKm = totalDistanceKilometers,
            AltitudeM = Mean(prevLocation.AltitudeM, curLocation.AltitudeM),
            GroundSpeedMs = Mean(prevLocation.GroundSpeedMs, curLocation.GroundSpeedMs),
        };
    }

    private static double? Mean(double? a, double? b) => a is null ? b : b is null ? a : (a + b) / 2;
}
