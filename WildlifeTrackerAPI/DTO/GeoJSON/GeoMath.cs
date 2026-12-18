namespace WildlifeTrackerAPI.DTO.GeoJSON;

public static class GeoMath
{
    private const double RadiusKilometers = 6371;

    /// <summary>The distance in kilometers between two coordinates in WGS 84.</summary>
    public static double Haversine(double lon1, double lat1, double lon2, double lat2)
    {
        var dlon = Radians(lon2 - lon1);
        var dlat = Radians(lat2 - lat1);

        var a = (Math.Sin(dlat / 2) * Math.Sin(dlat / 2))
                + Math.Cos(Radians(lat1)) * Math.Cos(Radians(lat2)) * (Math.Sin(dlon / 2) * Math.Sin(dlon / 2));
        var angle = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        return angle * RadiusKilometers;
    }

    private static double Radians(double degrees) => degrees * Math.PI / 180;
}
