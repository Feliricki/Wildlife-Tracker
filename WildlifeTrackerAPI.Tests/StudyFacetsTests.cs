using WildlifeTrackerAPI.DTO.MoveBank;
using Xunit;

namespace WildlifeTrackerAPI.Tests;

public class StudyFacetsTests
{
    public class Startup;

    [Fact]
    public void CountsEachValueOncePerStudyAndOrdersByHowCommonItIs()
    {
        var facets = StudyFacets.From(
        [
            ("Aquila chrysaetos, Aquila heliaca", "GPS"),
            ("Aquila chrysaetos", "GPS,Accelerometer"),
            ("Aquila heliaca,aquila heliaca", null),
            ("", "Accelerometer"),
        ]);

        Assert.Equal([new FacetValue("Aquila chrysaetos", 2), new FacetValue("Aquila heliaca", 2)], facets.Taxa);
        Assert.Equal([new FacetValue("Accelerometer", 2), new FacetValue("GPS", 2)], facets.Sensors);
    }

    [Fact]
    public void AStudyWithNoValuesAddsNothing()
    {
        var facets = StudyFacets.From([(null, null), ("", " , ")]);
        Assert.Empty(facets.Taxa);
        Assert.Empty(facets.Sensors);
    }
}
