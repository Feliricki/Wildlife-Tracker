using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using WildlifeTrackerAPI.JSON;

namespace WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs
{
    // The response when requesting for individuals.
    // Movebank is inconsistent about which fields it sends, and in what form, so everything except the
    // identifiers is optional and read leniently: a missing or oddly typed field comes out as null.
    public class IndividualJsonDTO
    {
        public readonly string type = "individual";
        [Required]
        [JsonPropertyName("id")]
        public long Id { get; set; }
        [Required]
        [JsonPropertyName("local_identifier")]
        public string LocalIdentifier { get; set; } = string.Empty;

        [JsonPropertyName("nick_name")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? NickName { get; set; }

        [JsonPropertyName("sex")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? Sex { get; set; }

        [JsonPropertyName("taxon_canonical_name")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? TaxonCanonicalName { get; set; }

        // Timestamps are passed on as Movebank wrote them (epoch milliseconds or "yyyy-MM-dd HH:mm:ss.fff", UTC);
        // the frontend reads either.
        [JsonPropertyName("timestamp_start")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? TimeStampStart { get; set; }

        [JsonPropertyName("timestamp_end")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? TimeStampEnd { get; set; }

        [JsonPropertyName("number_of_events")]
        [JsonConverter(typeof(LenientInt32Converter))]
        public int? NumberOfEvents { get; set; }

        [JsonPropertyName("number_of_deployments")]
        [JsonConverter(typeof(LenientInt32Converter))]
        public int? NumberOfDeployments { get; set; }

        [JsonPropertyName("mortality_date")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? MortalityDate { get; set; }

        [JsonPropertyName("mortality_type")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? MortalityType { get; set; }

        // Not every study sets these. They arrive as text (coordinates too) and are read by the frontend only when present.
        [JsonPropertyName("group_id")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? GroupId { get; set; }

        [JsonPropertyName("mortality_latitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? MortalityLatitude { get; set; }

        [JsonPropertyName("mortality_longitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? MortalityLongitude { get; set; }

        [JsonPropertyName("birth_hatch_latitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? BirthHatchLatitude { get; set; }

        [JsonPropertyName("birth_hatch_longitude")]
        [JsonConverter(typeof(LenientStringConverter))]
        public string? BirthHatchLongitude { get; set; }
    }
}
