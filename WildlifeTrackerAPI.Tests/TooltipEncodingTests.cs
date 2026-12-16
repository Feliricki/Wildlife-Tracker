using System.Net;
using WildlifeTrackerAPI.DTO.GeoJSON;
using WildlifeTrackerAPI.DTO.MoveBankAttributes.JsonDTOs;

namespace WildlifeTrackerAPI.Tests;

// The tooltip is inserted with innerHTML, and animal names are written by MoveBank study owners.
public class TooltipEncodingTests
{
    public class Startup;

    [Theory]
    [InlineData("<img src=x onerror=alert(1)>")]
    [InlineData("<script>alert(1)</script>")]
    [InlineData("</h5><svg onload=alert(1)>")]
    [InlineData("\"><a href='javascript:alert(1)'>name</a>")]
    [InlineData("&lt;img src=x&gt;")]
    public void AnimalNameCannotAddMarkup(string name)
    {
        var heading = Heading(name);

        Assert.DoesNotContain("<", heading);
        Assert.DoesNotContain(">", heading);
        Assert.DoesNotContain("\"", heading);
        Assert.DoesNotContain("'", heading);
        // What the browser displays is still the original name.
        Assert.Equal($"Animal: {name}", WebUtility.HtmlDecode(heading));
    }

    [Theory]
    [InlineData("Stork 42")]
    [InlineData("Jörg & Zoë")]
    [InlineData("O'Malley")]
    [InlineData("白鹳 🦩")]
    public void OrdinaryNamesDisplayUnchanged(string name)
    {
        Assert.Equal($"Animal: {name}", WebUtility.HtmlDecode(Heading(name)));
    }

    private static string Heading(string name)
    {
        var from = new LocationJsonDTO { Timestamp = 0 };
        var to = new LocationJsonDTO { Timestamp = 3_600_000, LocationLat = 1, LocationLong = 1 };
        var content = HelperFunctions.CreateContentHelper(name, from, to, 1, 1);

        Assert.StartsWith("<h5>", content);
        var end = content.IndexOf("</h5><h5>From:</h5>", StringComparison.Ordinal);
        return content["<h5>".Length..end];
    }
}
