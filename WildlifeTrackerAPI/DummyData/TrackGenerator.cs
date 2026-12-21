using Bogus;
using Bogus.Distributions.Gaussian;

namespace WildlifeTrackerAPI.DummyData;

// Independent random coordinates would draw scribbles, so each fix depends on the one before:
// a random walk that is pulled back towards the route or the center of the home range.
public static class TrackGenerator
{
    // How much of the previous offset carries over. Closer to 1 is smoother.
    private const double Persistence = 0.95;
    private static readonly double StepScale = Math.Sqrt(1 - Persistence * Persistence);

    public static IEnumerable<Fix> Generate(DummyStudy study, DummyAnimal animal)
    {
        // Seeded per animal: a track is the same whichever other animals are requested with it.
        var random = new Randomizer((int)animal.Id);
        var step = study.Spread * StepScale;
        var longitudeOffset = random.GaussianDouble(0, study.Spread);
        var latitudeOffset = random.GaussianDouble(0, study.Spread);

        for (var i = 0; i < animal.FixCount; i++)
        {
            var anchor = study.Movement == Movement.Route
                ? AlongRoute(study.Route, (double)i / Math.Max(1, animal.FixCount - 1))
                : study.Route[0];

            yield return new Fix(
                study.StartOf(animal) + study.Interval * i,
                new GeoPoint(
                    WrapLongitude(anchor.Longitude + longitudeOffset),
                    Math.Clamp(anchor.Latitude + latitudeOffset, -85, 85)));

            longitudeOffset = longitudeOffset * Persistence + random.GaussianDouble(0, step);
            latitudeOffset = latitudeOffset * Persistence + random.GaussianDouble(0, step);
        }
    }

    // progress 0 is the first waypoint, 0.5 the last, and 1 the first again.
    private static GeoPoint AlongRoute(GeoPoint[] route, double progress)
    {
        var position = (1 - Math.Abs(2 * progress - 1)) * (route.Length - 1);
        var index = Math.Min((int)position, route.Length - 2);
        var (from, to, t) = (route[index], route[index + 1], position - index);

        return new GeoPoint(
            from.Longitude + (to.Longitude - from.Longitude) * t,
            from.Latitude + (to.Latitude - from.Latitude) * t);
    }

    private static double WrapLongitude(double longitude) => ((longitude + 180) % 360 + 360) % 360 - 180;
}
