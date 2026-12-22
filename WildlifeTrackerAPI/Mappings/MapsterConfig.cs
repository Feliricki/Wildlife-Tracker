using System.Reflection;
using Mapster;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DTO.MoveBank.DirectReadDTOs;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Mappings
{
    public static class MapsterConfig
    {
        public static void RegisterMapsterConfiguration(this IServiceCollection services)
        {
            // TSource = Studies 
            //TDestination = StudyDTO
            TypeAdapterConfig<Studies, StudyDTO>
                .NewConfig()
                .Map(studyDto => studyDto.MainLocationLat, source => FloatParser(source.MainLocationLat))
                .Map(studyDto => studyDto.MainLocationLon, source => FloatParser(source.MainLocationLon))
                .Map(studyDto => studyDto.TimestampFirstDeployedLocation, source => source.TimeStampFirstDeployedLocation)
                .Map(studyDto => studyDto.TimestampLastDeployedLocation, source => source.TimeStampLastDeployedLocation);

            // The CSV fallback has real timestamps; the JSON DTO carries them as text in Movebank's own format.
            TypeAdapterConfig<IndividualRecord, IndividualJsonDTO>
                .NewConfig()
                .Map(dto => dto.TimeStampStart, record => FormatTimestamp(record.TimeStampStart))
                .Map(dto => dto.TimeStampEnd, record => FormatTimestamp(record.TimeStampEnd))
                .Map(dto => dto.BirthHatchLatitude, record => FormatNumber(record.BirthHatchLat))
                .Map(dto => dto.BirthHatchLongitude, record => FormatNumber(record.BirthHatchLon))
                .Map(dto => dto.NumberOfDeployments, record => record.NumberOfDeployements)
                .Map(dto => dto.MortalityLatitude, record => FormatNumber(record.MortalityLat))
                .Map(dto => dto.MortalityLongitude, record => FormatNumber(record.MortalityLon));

            TypeAdapterConfig<DeploymentRecord, DeploymentJsonDTO>
                .NewConfig()
                .Map(dto => dto.IndividualId, record => record.IndividualId == null ? null : record.IndividualId.Value.ToString(System.Globalization.CultureInfo.InvariantCulture))
                .Map(dto => dto.DeployOnTimestamp, record => FormatTimestamp(record.DeployOnTimestamp));

            TypeAdapterConfig.GlobalSettings.Scan(Assembly.GetExecutingAssembly());
        }

        private static string? FormatNumber(double? number) =>
            number?.ToString(System.Globalization.CultureInfo.InvariantCulture);

        private static string? FormatTimestamp(DateTime? timestamp) =>
            timestamp?.ToString("yyyy-MM-dd HH:mm:ss.fff", System.Globalization.CultureInfo.InvariantCulture);

        private static float? FloatParser(string? num)
        {
            if (num == null)
            {
                return null;
            }
            if (float.TryParse(num, out var floatNum))
            {
                return floatNum;
            }
            else
            {
                return null;
            }
        }

    }
}
