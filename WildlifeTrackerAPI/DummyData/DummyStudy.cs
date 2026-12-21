using System.Globalization;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.DummyData;

public enum Movement
{
    // Follows Route out and back over the length of the track.
    Route,
    // Wanders around the first point of Route, staying within a few Spread of it.
    HomeRange,
}

public readonly record struct GeoPoint(double Longitude, double Latitude);

public readonly record struct Fix(DateTime Timestamp, GeoPoint Position);

public record DummyAnimal(long Id, long TagId, string Name, string TagName, int FixCount, int StartDelay = 0);

public record DummyStudy(
    long Id,
    string Name,
    string Objective,
    string Taxon,
    string ContactPerson,
    Movement Movement,
    GeoPoint[] Route,
    double Spread,
    TimeSpan Interval,
    IReadOnlyList<DummyAnimal> Animals)
{
    // A fixed date, so the output is the same on every day and every machine.
    public static readonly DateTime Start = new(2024, 1, 1);

    // Animals are tagged at different times, so tracks start (and end) staggered.
    public DateTime StartOf(DummyAnimal animal) => Start + Interval * animal.StartDelay;

    public DateTime EndOf(DummyAnimal animal) => StartOf(animal) + Interval * Math.Max(0, animal.FixCount - 1);

    public Studies ToEntity()
    {
                return new Studies
        {
            Id = Id,
            Name = Name,
            StudyObjective = Objective,
            Acknowledgements = "Generated test data.",
            Citation = "Generated test data. This is not a real study.",
            LicenseType = "CC_0",
            IHaveDownloadAccess = true,
            ICanSeeData = true,
            IsTest = true,
            MainLocationLat = Route[0].Latitude.ToString(CultureInfo.InvariantCulture),
            MainLocationLon = Route[0].Longitude.ToString(CultureInfo.InvariantCulture),
            NumberOfIndividuals = Animals.Count,
            NumberOfDeployments = Animals.Count,
            NumberOfTags = Animals.Count,
            NumberOfDeployedLocations = Animals.Sum(animal => animal.FixCount),
            TimeStampFirstDeployedLocation = Start,
            TimeStampLastDeployedLocation = Animals.Max(EndOf),
            TaxonIds = Taxon,
            SensorTypeIds = "GPS",
            ContactPersonName = ContactPerson,
        };
    }
}
