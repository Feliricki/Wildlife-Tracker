using System.Text.Json.Serialization;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;

namespace WildlifeTrackerAPI.DTO.GeoJSON;

/// <summary>The studies as GeoJSON points, which is what the map's clustering works from.</summary>
public class StudyFeatureCollection
{
    [JsonPropertyName(name: "type")]
    public string Type => "FeatureCollection";

    [JsonPropertyName(name: "features")]
    public List<Feature<StudyDTO, Point>> Features { get; set; } = [];

    public static StudyFeatureCollection Create(IEnumerable<StudyDTO> studies) => new()
    {
        Features = studies
            .Where(study => study.MainLocationLat is not null && study.MainLocationLon is not null)
            .Select(study => new Feature<StudyDTO, Point>
            {
                Geometry = new Point([study.MainLocationLon!.Value, study.MainLocationLat!.Value]),
                Properties = study,
            })
            .ToList(),
    };
}
