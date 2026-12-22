using System.Text.Json.Serialization;
using WildlifeTrackerAPI.JSON;

namespace WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs
{
    /// <summary>
    /// What is known about one deployment of a tag on an animal. Movebank leaves most of these empty, so everything but the
    /// identifier is optional and read leniently.
    /// </summary>
    public class DeploymentJsonDTO
    {
        public readonly string type = "deployment";

        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("individual_id")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? IndividualId { get; set; }

        [JsonPropertyName("local_identifier")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? LocalIdentifier { get; set; }

        [JsonPropertyName("animal_life_stage")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? AnimalLifeStage { get; set; }

        [JsonPropertyName("animal_reproductive_condition")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? AnimalReproductiveCondition { get; set; }

        [JsonPropertyName("animal_mass")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? AnimalMass { get; set; }

        [JsonPropertyName("deploy_on_latitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? DeployOnLatitude { get; set; }

        [JsonPropertyName("deploy_on_longitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? DeployOnLongitude { get; set; }

        [JsonPropertyName("deploy_on_timestamp")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? DeployOnTimestamp { get; set; }
    }
}
