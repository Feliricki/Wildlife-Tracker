namespace WildlifeTrackerAPI.DTO.MoveBank
{
    /// <summary>One value of a filter and how many studies have it.</summary>
    public record FacetValue(string Name, int Studies);

    /// <summary>What the study list can be narrowed by: the species and the sensors that studies have.</summary>
    public record StudyFacets(IReadOnlyList<FacetValue> Taxa, IReadOnlyList<FacetValue> Sensors)
    {
        /// <summary>Counts every value of the comma-separated lists once per study. The most common come first.</summary>
        public static StudyFacets From(IEnumerable<(string? Taxa, string? Sensors)> studies)
        {
            var taxa = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            var sensors = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var (taxaList, sensorList) in studies)
            {
                Count(taxa, taxaList);
                Count(sensors, sensorList);
            }
            return new StudyFacets(Ordered(taxa), Ordered(sensors));
        }

        private static void Count(Dictionary<string, int> counts, string? list)
        {
            // A study that names a value twice still counts once.
            foreach (var name in (list ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                counts[name] = counts.GetValueOrDefault(name) + 1;
            }
        }

        private static List<FacetValue> Ordered(Dictionary<string, int> counts) =>
            counts.OrderByDescending(pair => pair.Value).ThenBy(pair => pair.Key, StringComparer.OrdinalIgnoreCase)
                .Select(pair => new FacetValue(pair.Key, pair.Value)).ToList();
    }
}
