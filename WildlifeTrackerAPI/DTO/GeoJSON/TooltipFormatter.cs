using System.Net;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;

namespace WildlifeTrackerAPI.DTO.GeoJSON;

/// <summary>Builds the HTML shown when hovering a track segment.</summary>
public static class TooltipFormatter
{
    public static string CreateContent(
        string localIdentifier,
        LocationJsonDTO from,
        LocationJsonDTO to,
        double distanceKm,
        double cumulativeDistanceKm)
    {
        var elapsed = TimeBetween(from.Timestamp, to.Timestamp);

        // The frontend inserts this as HTML, and the name is free text from MoveBank, so it must be encoded.
        return $"<h5>Animal: {WebUtility.HtmlEncode(localIdentifier)}</h5>"
               + $"<h5>From:</h5>"
               + $"<span>latitude: {from.LocationLat}</span><br>"
               + $"<span>longitude: {from.LocationLong}</span><br><br>"
               + $"<h5>To:</h5>"
               + $"<span>latitude: {to.LocationLat}</span><br>"
               + $"<span>longitude: {to.LocationLong}</span><br><br>"
               + $"<span>Distance This Event: {Math.Round(distanceKm, 4)} kilometers.</span><br>"
               + $"<span>Cumulative Distance: {Math.Round(cumulativeDistanceKm, 4)} kilometers.</span><br><br>"
               + $"<span>Start {FormatTimestamp(from.Timestamp)}</span><br>"
               + $"<span>End {FormatTimestamp(to.Timestamp)}</span><br><br>"
               + $"<span>Time Elapsed: {FormatDuration(elapsed)}</span><br><br>"
               + $"<span>Speed: {Math.Round(distanceKm / elapsed.TotalHours, 4)} kilometers per hour</span><br>";
    }

    private static string FormatDuration(TimeSpan duration)
    {
        List<string> parts = [];
        if (duration.Days > 0) parts.Add($"{duration.Days} days");
        if (duration.Hours > 0) parts.Add($"{duration.Hours} hours");
        if (duration.Minutes > 0) parts.Add($"{duration.Minutes} minutes");
        if (duration.Seconds > 0) parts.Add($"{duration.Seconds} seconds");
        return string.Join(" ", parts);
    }

    private static TimeSpan TimeBetween(long fromMilliseconds, long toMilliseconds)
        => DateTimeOffset.FromUnixTimeMilliseconds(toMilliseconds) - DateTimeOffset.FromUnixTimeMilliseconds(fromMilliseconds);

    private static string FormatTimestamp(long milliseconds)
    {
        var date = DateTimeOffset.FromUnixTimeMilliseconds(milliseconds).LocalDateTime;
        return "Date: " + date.ToLongDateString() + " Time: " + date.ToLongTimeString();
    }
}
