using MessagePack;
using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace WildlifeTrackerAPI.DTO.MoveBank;


// TODO: This class will need a custom validator.
[MessagePackObject(keyAsPropertyName:true)]
public class TrackRequest
{
    [Required]
    [JsonPropertyName(name: "studyId")]
    public long StudyId { get; set; }
    [JsonPropertyName(name: "localIdentifiers")]
    public List<string>? LocalIdentifiers { get; set; } = null;
    /// <summary>
    /// Every animal of the study is wanted. Movebank returns all of them when no individual is named, so the names are
    /// left out of the upstream query: shorter, and not subject to <see cref="Attributes.TrackRequestValidatorAttribute.MaxIndividuals"/>.
    /// </summary>
    [JsonPropertyName(name: "allIndividuals")]
    public bool AllIndividuals { get; set; }
    [JsonPropertyName(name: "sensorType")] public string? SensorType { get; set; } = null;

    [JsonPropertyName(name: "geometryType")]
    public string? GeometryType { get; set; } = null;
    [JsonPropertyName(name: "options")] public TrackOptions Options { get; set; } = default!;
}

[MessagePackObject(keyAsPropertyName:true)]
public class TrackOptions
{
    [JsonPropertyName(name: "maxEventsPerIndividual")]
    public int? MaxEventsPerIndividual { get; set; }
    
    [JsonPropertyName(name:"timestampStart")]
    public long? TimestampStart { get; set; }
    
    [JsonPropertyName(name: "timestampEnd")]
    public long? TimestampEnd { get; set; }
    
    [JsonPropertyName(name: "attributes")]
    public string? Attributes { get; set; }

    [JsonPropertyName(name: "eventProfile")]
    public string? EventProfile { get; set; } = null;
}
