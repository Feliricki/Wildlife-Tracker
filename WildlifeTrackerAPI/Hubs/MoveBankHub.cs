using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Serialization;
using CsvHelper;
using MessagePack;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using WildlifeTrackerAPI.Attributes;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO.GeoJSON;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DTO.MoveBank.DirectReadRecords;
using WildlifeTrackerAPI.Services;

namespace WildlifeTrackerAPI.Hubs
{
    /// <summary>One batch of track segments for a single animal, as sent to the client.</summary>
    [MessagePackObject]
    public class TrackChunk
    {
        [Key(0)]
        [JsonPropertyName(name: "features")]
        public List<Feature<LineStringProperties, LineStringGeometry>> Features { get; set; } = [];
        [Key(1)]
        [JsonPropertyName(name: "individualLocalIdentifier")]
        public string IndividualLocalIdentifier { get; set; } = null!;
        [Key(2)]
        [JsonPropertyName(name: "count")]
        public int Count { get; set; }
        [Key(3)]
        [JsonPropertyName(name: "index")]
        public int Index { get; set; }
        /// <summary>How many segments the whole request comes to, so the client can show progress.</summary>
        [Key(4)]
        [JsonPropertyName(name: "totalSegments")]
        public int TotalSegments { get; set; }
    }

    public interface IMoveBankHub
    {
        IAsyncEnumerable<byte[]> StreamTracks(
            TrackRequest request,
            CancellationToken cancellationToken);
    }

    public class MoveBankHub(ILogger<MoveBankHub> logger) : Hub<IMoveBankHub>
    {
        private const int SegmentsPerChunk = 1000;

        public override Task OnConnectedAsync()
        {
            logger.LogDebug("Hub connection established.");
            return base.OnConnectedAsync();
        }

        public override Task OnDisconnectedAsync(Exception? exception)
        {
            logger.LogDebug(exception, "Hub connection closed.");
            return base.OnDisconnectedAsync(exception);
        }

        /// <summary>
        /// True when the event falls inside the requested range (either end may be open).
        /// MoveBank is asked for the range too, but checking here keeps the result right whatever it returns.
        /// </summary>
        private static bool IsInRange(DateTime timestamp, long? startMilliseconds, long? endMilliseconds)
        {
            var milliseconds = new DateTimeOffset(timestamp).ToUnixTimeMilliseconds();
            return (startMilliseconds is null || milliseconds >= startMilliseconds)
                   && (endMilliseconds is null || milliseconds <= endMilliseconds);
        }

        /// <summary>Streams the requested animals' tracks, one animal at a time, in chunks of segments.</summary>
        public async IAsyncEnumerable<byte[]> StreamTracks(
            TrackRequest request,
            [FromServices] IMoveBankService moveBankService,
            [FromServices] IMoveBankClient moveBankClient,
            [EnumeratorCancellation] CancellationToken cancellationToken)
        {
            if (TrackRequestValidatorAttribute.Validate(request) is { } problem)
            {
                throw new HubException(problem);
            }

            logger.LogInformation(
                "Streaming events for study {StudyId} ({Count}).",
                request.StudyId, request.AllIndividuals ? "all individuals" : $"{request.LocalIdentifiers!.Count} individuals");

            var isAdmin = Context.User?.IsInRole(RoleNames.Administrator) ?? false;
            if (!await moveBankService.CanAccessStudyAsync(request.StudyId, isAdmin))
            {
                throw new HubException("User is not authorized to view this study.");
            }

            // TODO: Decide if this http call still needs to be made if all requested individuals are cached.
            var extras = await moveBankService.GetOptionalEventAttributesAsync(request.StudyId);
            var response = await moveBankClient.RequestEvents(request, extras);

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var streamReader = new StreamReader(stream, Encoding.UTF8);
            using var csvReader = new CsvReader(streamReader, CultureInfo.InvariantCulture);

            // Grouping needs every record anyway, so the size of the whole answer is known before the first chunk is sent.
            var groups = csvReader
                .GetRecords<EventRecord>()
                .Where(record => record?.Timestamp is not null && record.LocationLat is not null && record.LocationLong is not null)
                .Where(record => IsInRange(record.Timestamp!.Value, request.Options.TimestampStart, request.Options.TimestampEnd))
                .GroupBy(
                    record => record.IndividualLocalIdentifier,
                    (localIdentifier, records) => new EventRecordGroup
                    {
                        IndividualLocalIdentifier = localIdentifier,
                        Records = records,
                    })
                .ToList();

            // n events make n - 1 segments. Animals without an identifier are skipped by the track builder.
            var totalSegments = groups.Sum(group =>
                group.IndividualLocalIdentifier is null ? 0 : Math.Max(group.Records!.Count() - 1, 0));

            var tracks = groups.Select(TrackBuilder.ToLineStringGroup);

            foreach (var track in tracks)
            {
                var index = 0;
                foreach (var segments in track.Features.Chunk(SegmentsPerChunk))
                {
                    cancellationToken.ThrowIfCancellationRequested();

                    yield return MessagePackSerializer.Serialize(
                        new TrackChunk
                        {
                            Features = [.. segments],
                            IndividualLocalIdentifier = track.IndividualLocalIdentifier,
                            Count = segments.Length,
                            Index = index++,
                            TotalSegments = totalSegments,
                        },
                        cancellationToken: cancellationToken);
                }
            }
        }
    }
}
