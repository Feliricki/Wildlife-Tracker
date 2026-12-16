using WildlifeTrackerAPI.DTO.GeoJSON;

namespace WildlifeTrackerAPI.DummyData;

// Approximates MoveBank's event reduction profiles. The UI always sends one of them.
public static class EventReduction
{
    public static IEnumerable<Fix> Apply(string? profile, IReadOnlyList<Fix> fixes) => profile switch
    {
        // 24 hours between events
        "EURING_01" => KeepWhen(fixes, (last, next) => next.Timestamp - last.Timestamp >= TimeSpan.FromHours(24)),
        // 50 kilometers between events
        "EURING_02" => KeepWhen(fixes, (last, next) => HelperFunctions.Haversine(
            last.Position.Longitude, last.Position.Latitude,
            next.Position.Longitude, next.Position.Latitude) >= 50),
        // The last 30 days
        "EURING_03" => fixes.Where(fix => fix.Timestamp >= fixes[^1].Timestamp.AddDays(-30)),
        // 0.25 degrees of movement
        "EURING_04" => KeepWhen(fixes, (last, next) =>
            Math.Abs(next.Position.Longitude - last.Position.Longitude) >= 0.25
            || Math.Abs(next.Position.Latitude - last.Position.Latitude) >= 0.25),
        _ => fixes,
    };

    private static IEnumerable<Fix> KeepWhen(IEnumerable<Fix> fixes, Func<Fix, Fix, bool> isFarEnough)
    {
        Fix? last = null;
        foreach (var fix in fixes)
        {
            if (last is { } previous && !isFarEnough(previous, fix)) continue;
            last = fix;
            yield return fix;
        }
    }
}
