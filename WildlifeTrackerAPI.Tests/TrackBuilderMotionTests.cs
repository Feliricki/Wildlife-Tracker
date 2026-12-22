using WildlifeTrackerAPI.DTO.GeoJSON;
using WildlifeTrackerAPI.DTO.MoveBank.DirectReadRecords;

namespace WildlifeTrackerAPI.Tests;

public class TrackBuilderMotionTests
{
    public class Startup;

    private static EventRecord Event(int day, double? altitude, double? speed, double? msl = null) => new()
    {
        IndividualLocalIdentifier = "a",
        Timestamp = new DateTime(2024, 1, day, 0, 0, 0, DateTimeKind.Utc),
        LocationLat = 10 + day,
        LocationLong = 20,
        HeightAboveEllipsoid = altitude,
        HeightAboveMsl = msl,
        GroundSpeed = speed,
    };

    private static List<LineStringProperties> Build(params EventRecord[] records) =>
        [.. TrackBuilder.ToLineStringFeatures(new EventRecordGroup { IndividualLocalIdentifier = "a", Records = records }).Select(f => f.Properties)];

    [Fact]
    public void ASegmentAveragesItsEndsAndKeepsTheOneItHas()
    {
        var segments = Build(Event(1, 100, 4), Event(2, 300, null), Event(3, null, 6));

        Assert.Equal(200, segments[0].AltitudeM);
        Assert.Equal(4, segments[0].GroundSpeedMs);
        Assert.Equal(300, segments[1].AltitudeM);
        Assert.Equal(6, segments[1].GroundSpeedMs);
    }

    [Fact]
    public void WithoutTheColumnsThereIsNothing()
    {
        var segments = Build(Event(1, null, null), Event(2, null, null));

        Assert.Null(segments[0].AltitudeM);
        Assert.Null(segments[0].GroundSpeedMs);
    }

    [Fact]
    public void SeaLevelStandsInWhenThereIsNoEllipsoidHeight()
    {
        var segments = Build(Event(1, null, null, 50), Event(2, null, null, 70));

        Assert.Equal(60, segments[0].AltitudeM);
    }
}
