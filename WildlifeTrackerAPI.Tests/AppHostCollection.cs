namespace WildlifeTrackerAPI.Tests;

// Tests that start the API run one after another: startup writes Mapster's global configuration.
[CollectionDefinition(Name)]
public class AppHostCollection
{
    public const string Name = "App host";
}
