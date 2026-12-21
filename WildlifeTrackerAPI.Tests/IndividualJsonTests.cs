using System.Text.Json;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;
using Xunit;

namespace WildlifeTrackerAPI.Tests;

public class IndividualJsonTests
{
    // An empty Startup, like the one in DummyDataTests, to opt out of shared DI setup.
    public class Startup;

    [Fact]
    public void ReadsTheExtraFieldsWhenMovebankSendsThem()
    {
        var json = """[{"id":1,"local_identifier":"A","nick_name":"Ace","sex":"f","taxon_canonical_name":"Grus grus","timestamp_start":1704067200000,"timestamp_end":"2024-03-01 00:00:00.000","number_of_events":"42"}]""";

        var individual = Assert.Single(JsonSerializer.Deserialize<List<IndividualJsonDTO>>(json)!);

        Assert.Equal("Ace", individual.NickName);
        Assert.Equal("1704067200000", individual.TimeStampStart);
        Assert.Equal("2024-03-01 00:00:00.000", individual.TimeStampEnd);
        Assert.Equal(42, individual.NumberOfEvents);
    }

    [Fact]
    public void MissingOrOddlyTypedFieldsDoNotFailTheList()
    {
        var json = """[{"id":1,"local_identifier":"A","sex":{"x":1},"number_of_events":"many","nick_name":null},{"id":2,"local_identifier":"B"}]""";

        var individuals = JsonSerializer.Deserialize<List<IndividualJsonDTO>>(json)!;

        Assert.Equal(2, individuals.Count);
        Assert.Null(individuals[0].Sex);
        Assert.Null(individuals[0].NumberOfEvents);
        Assert.Null(individuals[1].TaxonCanonicalName);
    }
}
