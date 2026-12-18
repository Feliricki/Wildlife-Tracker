using MessagePack;
using WildlifeTrackerAPI.DTO.MoveBankAttributes.JsonDTOs;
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
    [JsonPropertyName(name: "content")]
    public string Content { get; set; } = default!;
    [Key(3)]
    [JsonPropertyName(name: "distanceKm")]
    public double DistanceKm { get; set; }
    [Key(4)]
    [JsonPropertyName(name: "distanceTravelledKm")]
    public double DistanceTravelledKm { get; set; }

    public static LineStringProperties Create(
        LocationJsonDTO prevLocation,
        LocationJsonDTO curLocation,
        string individualLocalIdentifier,
        double currentDistanceKilometers,
        double totalDistanceKilometers)
    {
        return new LineStringProperties()
        {
            SourceTimestamp = prevLocation.Timestamp,
            DestinationTimestamp = curLocation.Timestamp,
            Content = HelperFunctions.CreateContentHelper(
                localIdentifier: individualLocalIdentifier,
                curLocation: prevLocation,
                nextLocation: curLocation,
                curDistance: currentDistanceKilometers,
                cumulativeDistance: totalDistanceKilometers),
            DistanceKm = currentDistanceKilometers,
            DistanceTravelledKm = totalDistanceKilometers
        };
    }

}
