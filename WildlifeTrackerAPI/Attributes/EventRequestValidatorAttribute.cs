using System.ComponentModel.DataAnnotations;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;

namespace WildlifeTrackerAPI.Attributes
{
    /// <summary>
    /// Checks an <see cref="EventRequest"/>. The hub applies the same rules through <see cref="Validate"/>,
    /// because model validation does not run for SignalR calls.
    /// </summary>
    public class EventRequestValidatorAttribute : ValidationAttribute
    {
        /// <summary>The most animals one request may ask for. Each one is part of the upstream MoveBank query.</summary>
        public const int MaxIndividuals = 100;

        private static readonly string[] GeometryTypes = ["linestring", "point"];

        public EventRequestValidatorAttribute() : base("Event Request is invalid")
        {
        }

        /// <returns>What is wrong with the request, or null if it is acceptable.</returns>
        public static string? Validate(EventRequest? request)
        {
            if (request is null)
            {
                return "Invalid object.";
            }

            if (request.LocalIdentifiers is not { Count: > 0 })
            {
                return "No individual local identifier requested.";
            }

            if (request.LocalIdentifiers.Count > MaxIndividuals)
            {
                return $"At most {MaxIndividuals} individuals can be requested at once.";
            }

            if (request.LocalIdentifiers.Any(string.IsNullOrWhiteSpace))
            {
                return "Individual local identifiers cannot be empty.";
            }

            if (request.GeometryType is not null && !GeometryTypes.Contains(request.GeometryType.ToLowerInvariant()))
            {
                return "Invalid geometry type. Must be linestring or point.";
            }

            if (request.SensorType is not null && !TagTypes.IsLocationSensor(request.SensorType))
            {
                return "Invalid sensor.";
            }

            if (request.Options?.EventProfile is null)
            {
                return "Event profile must be provided.";
            }

            if (request.Options.MaxEventsPerIndividual is <= 0)
            {
                return "The maximum number of events must be positive.";
            }

            if (request.Options.TimestampStart is { } start && request.Options.TimestampEnd is { } end && end < start)
            {
                return "Invalid timestamp";
            }

            return null;
        }

        protected override ValidationResult? IsValid(object? value, ValidationContext validationContext)
            => Validate(value as EventRequest) is { } problem ? new ValidationResult(problem) : ValidationResult.Success;
    }
}
