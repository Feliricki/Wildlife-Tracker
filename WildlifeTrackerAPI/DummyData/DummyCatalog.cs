using Bogus;

namespace WildlifeTrackerAPI.DummyData;

// Every dummy study. The numbered ones are deliberate scenarios and sort first by name;
// the rest are filler for the map markers, search and paging.
// To add a scenario, append it after the existing ones in Create().
public static class DummyCatalog
{
    public const long LongMigrationId = 900_001;
    public const long DenseClusterId = 900_002;
    public const long AntimeridianId = 900_003;
    public const long EmptyTracksId = 900_004;
    public const long StressTestId = 900_005;

    private const long FirstFillerId = 900_101;
    private const int FillerCount = 35;
    private const int Seed = 42;

    private static readonly TimeSpan SixHours = TimeSpan.FromHours(6);
    private static readonly TimeSpan OneDay = TimeSpan.FromDays(1);

    // Places on land, so the filler studies don't end up in the ocean.
    private static readonly GeoPoint[] Habitats =
    [
        new(-110.5, 44.6), new(-99.0, 39.0), new(-84.0, 10.3), new(-62.0, -4.0), new(-70.0, -45.0),
        new(10.5, 51.0), new(25.0, 62.0), new(35.0, -2.5), new(24.0, -20.0), new(78.5, 22.5),
        new(103.0, 47.0), new(134.0, -24.0), new(114.0, 1.0), new(-150.0, 64.5),
    ];

    private static readonly string[] Taxa =
    [
        "Ciconia ciconia", "Canis lupus", "Loxodonta africana", "Aquila chrysaetos",
        "Panthera onca", "Cervus elaphus", "Ursus arctos", "Vultur gryphus",
    ];

    public static IReadOnlyList<DummyStudy> Studies { get; } = Create();

    private static readonly Dictionary<long, DummyStudy> ById = Studies.ToDictionary(study => study.Id);

    public static DummyStudy? Find(long id) => ById.GetValueOrDefault(id);

    private static List<DummyStudy> Create() =>
    [
        new(LongMigrationId,
            "[FAKE] 1. Long migration",
            "Germany to South Africa and back: long paths across continents.",
            "Ciconia ciconia",
            "Dummy Data",
            Movement.Route,
            [new(11.0, 52.0), new(19.0, 47.5), new(29.0, 41.0), new(36.0, 36.5), new(35.0, 31.0),
             new(32.5, 25.0), new(32.0, 15.0), new(35.0, 0.0), new(30.0, -15.0), new(25.0, -29.0)],
            Spread: 0.8,
            SixHours,
            Animals(LongMigrationId, count: 8, fixes: 1464, stagger: true)),

        new(DenseClusterId,
            "[FAKE] 2. Dense local cluster",
            "Many overlapping fixes in a few kilometers: heatmap, screen grid and picking.",
            "Loxodonta africana",
            "Dummy Data",
            Movement.HomeRange,
            [new(34.83, -2.33)],
            Spread: 0.03,
            SixHours,
            Animals(DenseClusterId, count: 12, fixes: 1464, stagger: true)),

        // Longitudes run past -180 so that interpolation takes the short way; TrackGenerator wraps them.
        new(AntimeridianId,
            "[FAKE] 3. Antimeridian crossing",
            "Alaska to New Zealand and back: longitude jumps between 180 and -180.",
            "Limosa lapponica",
            "Dummy Data",
            Movement.Route,
            [new(-164.0, 61.0), new(-172.0, 40.0), new(-178.0, 15.0), new(-182.0, -10.0), new(-184.5, -38.0)],
            Spread: 0.8,
            SixHours,
            Animals(AntimeridianId, count: 6, fixes: 1464)),

        new(EmptyTracksId,
            "[FAKE] 4. Empty and tiny tracks",
            "Animals with zero, one and two fixes, next to one normal track.",
            "Canis lupus",
            "Dummy Data",
            Movement.HomeRange,
            [new(-110.5, 44.6)],
            Spread: 0.2,
            OneDay,
            [
                Animal(EmptyTracksId, 1, "A-no-fixes", fixes: 0),
                Animal(EmptyTracksId, 2, "B-one-fix", fixes: 1),
                Animal(EmptyTracksId, 3, "C-two-fixes", fixes: 2),
                Animal(EmptyTracksId, 4, "D-normal", fixes: 365),
            ]),

        // Daily fixes, so the UI's default "24 hours between events" profile drops none of them.
        new(StressTestId,
            "[FAKE] 5. Stress test (100k segments)",
            "100 animals with 1,000 segments each. Select all of them to load 100k.",
            "Connochaetes taurinus",
            "Dummy Data",
            Movement.HomeRange,
            [new(24.0, -8.0)],
            Spread: 5,
            OneDay,
            Animals(StressTestId, count: 100, fixes: 1001)),

        .. Filler(),
    ];

    private static IEnumerable<DummyStudy> Filler()
    {
        var faker = new Faker { Random = new Randomizer(Seed) };

        for (var i = 0; i < FillerCount; i++)
        {
            var id = FirstFillerId + i;
            var habitat = Habitats[i % Habitats.Length];
            var center = new GeoPoint(
                habitat.Longitude + faker.Random.Double(-2, 2),
                habitat.Latitude + faker.Random.Double(-2, 2));
            var taxon = faker.PickRandom(Taxa);

            yield return new DummyStudy(
                id,
                $"[FAKE] {taxon} in {faker.Address.City()} ({id})",
                faker.Lorem.Sentence(12),
                taxon,
                faker.Name.FullName(),
                Movement.HomeRange,
                [center],
                Spread: faker.Random.Double(0.05, 1),
                SixHours,
                Animals(id, faker.Random.Int(2, 15), faker.Random.Int(200, 1500)));
        }
    }

    private static List<DummyAnimal> Animals(long studyId, int count, int fixes, bool stagger = false)
    {
        var faker = new Faker { Random = new Randomizer((int)studyId) };
        return Enumerable.Range(1, count)
            .Select(number => Animal(studyId, number, $"{faker.Name.FirstName()}-{number:000}", fixes, stagger))
            .ToList();
    }

    // When staggered, every fourth animal starts at the same time; the others start up to three eighths in, and
    // every third one stops a fifth early.
    private static DummyAnimal Animal(long studyId, int number, string name, int fixes, bool stagger = false)
    {
        var delay = stagger ? (number - 1) % 4 * fixes / 8 : 0;
        var early = stagger && number % 3 == 0 ? fixes / 5 : 0;

        return new(
            Id: studyId * 1000 + number,
            TagId: studyId * 1000 + 500 + number,
            Name: name,
            TagName: $"TAG-{studyId}-{number:000}",
            FixCount: fixes - delay - early,
            StartDelay: delay);
    }
}
