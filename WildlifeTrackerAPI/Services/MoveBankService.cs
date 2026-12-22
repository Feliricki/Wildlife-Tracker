using CsvHelper;
using Mapster;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using System;
using System.Globalization;
using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.DTO.GeoJSON;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.DTO.MoveBank.DirectReadDTOs;
using WildlifeTrackerAPI.DTO.MoveBank.DirectReadRecords;
using WildlifeTrackerAPI.DTO.MoveBank.JsonDTOs;
using WildlifeTrackerAPI.Enums;
using WildlifeTrackerAPI.Models;
using WildlifeTrackerAPI.Repositories;
using TrackRequest = WildlifeTrackerAPI.DTO.MoveBank.TrackRequest;
using JsonSerializer = System.Text.Json.JsonSerializer;

namespace WildlifeTrackerAPI.Services
{
    public interface IMoveBankService
    {
        Task<PagedResult<StudyDTO>> GetStudiesAsync(int pageIndex, int pageSize, string? sortColumn, string? sortOrder, string? filterColumn, string? filterQuery, bool isUserAdmin, string? taxon = null, string? sensor = null);
        /// <summary>The species and sensors the studies a user may see have, with how many studies each is in, for the filters of the study list.</summary>
        Task<StudyFacets> GetStudyFacetsAsync(bool isUserAdmin);
        Task<StudyDTO?> GetStudyAsync(long studyId, bool isUserAdmin);
        Task<bool> CanAccessStudyAsync(long studyId, bool isUserAdmin);
        Task<object> GetAllStudiesAsync(bool isUserAdmin, bool geojsonFormat);
        Task<string> GetJsonDataAsync(string entityType, long studyId, string sortOrder, bool isUserAdmin);
        /// <summary>The optional event columns (speed, altitude) this study records, to be asked for with its events. Empty when unknown.</summary>
        Task<IReadOnlyCollection<string>> GetOptionalEventAttributesAsync(long studyId);
    }
    public class MoveBankService : IMoveBankService
    {
        private readonly IMoveBankClient _client;
        private readonly IStudyRepository _studyRepository;
        private readonly IApiCachingService _cachingService;

        public MoveBankService(
            IMoveBankClient client,
            IStudyRepository studyRepository,
            IApiCachingService cachingService)
        {
            _client = client;
            _studyRepository = studyRepository;
            _cachingService = cachingService;
        }

        public async Task<StudyDTO?> GetStudyAsync(long studyId, bool isUserAdmin)
        {
            var cacheKey = $"GetStudy:{isUserAdmin}-{studyId}";
            return await _cachingService.GetOrCreateAsync(cacheKey, async () =>
            {
                var study = await _studyRepository.GetStudyByIdAsync(studyId);

                if (study == null || !study.IHaveDownloadAccess)
                {
                    return null; // Or throw a specific exception
                }

                if (!isUserAdmin && !StudyLicensePolicy.AllowsEveryone(study))
                {
                    return null; // Or throw an unauthorized exception
                }

                return study.Adapt<StudyDTO>();
            });
        }

        // Must pass before anything is requested from MoveBank for a caller: requests carry our API token
        // and can accept license terms. Queried the same way as the study lists, so whatever is listed is accessible.
        public async Task<bool> CanAccessStudyAsync(long studyId, bool isUserAdmin)
        {
            var query = _studyRepository.GetStudiesQuery()
                .Where(s => s.Id == studyId && s.IHaveDownloadAccess);

            if (!isUserAdmin)
            {
                query = query.Where(StudyLicensePolicy.IsOpen);
            }

            return await query.AnyAsync();
        }

        public async Task<object> GetAllStudiesAsync(bool isUserAdmin, bool geojsonFormat)
        {
            var cacheKey = $"GetAllStudies:{isUserAdmin}-{geojsonFormat}";
            return await _cachingService.GetOrCreateAsync<object>(cacheKey, async () =>
            {
                var query = _studyRepository.GetStudiesQuery()
                    .Where(s => s.IHaveDownloadAccess);

                if (!isUserAdmin)
                {
                    query = query.Where(StudyLicensePolicy.IsOpen);
                }

                var dtoArray = await query.ProjectToType<StudyDTO>().ToArrayAsync();

                return geojsonFormat ? StudyFeatureCollection.Create(dtoArray) : dtoArray;
            });
        }

        public async Task<PagedResult<StudyDTO>> GetStudiesAsync(int pageIndex, int pageSize, string? sortColumn, string? sortOrder, string? filterColumn, string? filterQuery, bool isUserAdmin, string? taxon = null, string? sensor = null)
        {
            var cacheKey = $"GetStudies:{isUserAdmin}-{pageIndex}-{pageSize}-{sortColumn}-{sortOrder}-{filterColumn}-{filterQuery}-{taxon}-{sensor}";

            return await _cachingService.GetOrCreateAsync(cacheKey, async () =>
            {
                var query = _studyRepository.GetStudiesQuery()
                    .Where(s => s.IHaveDownloadAccess);

                if (!isUserAdmin)
                {
                    query = query.Where(StudyLicensePolicy.IsOpen);
                }

                // Both are literal pieces of the comma-separated lists the studies carry ("Aquila chrysaetos,Aquila heliaca").
                if (!string.IsNullOrWhiteSpace(taxon)) query = query.Where(s => s.TaxonIds.Contains(taxon));
                if (!string.IsNullOrWhiteSpace(sensor)) query = query.Where(s => s.SensorTypeIds.Contains(sensor));

                var dtoQuery = query.ProjectToType<StudyDTO>();

                return await PagedResult<StudyDTO>.CreateAsync(
                    dtoQuery,
                    pageIndex,
                    pageSize,
                    sortColumn,
                    sortOrder,
                    filterColumn,
                    filterQuery);
            });
        }

        public async Task<StudyFacets> GetStudyFacetsAsync(bool isUserAdmin)
        {
            return await _cachingService.GetOrCreateAsync($"StudyFacets:{isUserAdmin}", async () =>
            {
                var query = _studyRepository.GetStudiesQuery().Where(s => s.IHaveDownloadAccess);
                if (!isUserAdmin)
                {
                    query = query.Where(StudyLicensePolicy.IsOpen);
                }

                var rows = await query.Select(s => new { s.TaxonIds, s.SensorTypeIds }).ToListAsync();
                return StudyFacets.From(rows.Select(row => (row.TaxonIds, row.SensorTypeIds)));
            }, TimeSpan.FromHours(6));
        }

        // This method retrieves entity data from MoveBank API and returns it as JSON
        public async Task<string> GetJsonDataAsync(string entityType, long studyId, string sortOrder, bool isUserAdmin)
        {
            var cacheKey = $"GetJsonData:{isUserAdmin}-{entityType}-{studyId}-{sortOrder.ToUpperInvariant()}";
            return await _cachingService.GetOrCreateAsync(cacheKey, async () =>
            {
                var data = await GetEntityDataAsync(entityType, studyId, isUserAdmin);
                var sortedData = SortEntityData(sortOrder, data);
                return JsonSerializer.Serialize(sortedData);
            });
        }

        private async Task<object> GetEntityDataAsync(string entityType, long studyId, bool isUserAdmin)
        {
            var responseContent = await GetResponseContentAsync(entityType, studyId, isUserAdmin);
            return ParseResponseContent(entityType, responseContent);
        }

        public async Task<IReadOnlyCollection<string>> GetOptionalEventAttributesAsync(long studyId)
        {
            return await _cachingService.GetOrCreateAsync($"EventAttributes:{studyId}", async () =>
            {
                try
                {
                    var available = await _client.StudyAttributes(studyId);
                    // One altitude is enough, and the ellipsoid one is the better of the two.
                    var wanted = MoveBankClient.OptionalEventAttributes.Where(available.Contains).ToList();
                    if (wanted.Contains("height_above_ellipsoid")) wanted.Remove("height_above_msl");
                    return (IReadOnlyCollection<string>)wanted;
                }
                catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or CsvHelper.CsvHelperException)
                {
                    // Not knowing is not a reason to fail the events: they simply come without the extras.
                    return Array.Empty<string>();
                }
            }, TimeSpan.FromHours(6));
        }

        private const string DeploymentAttributes =
            "id,individual_id,tag_id,local_identifier,animal_life_stage,animal_reproductive_condition,animal_mass,capture_latitude,capture_longitude,deploy_on_latitude,deploy_on_longitude,deploy_on_timestamp";

        private async Task<byte[]> GetResponseContentAsync(string entityType, long studyId, bool isUserAdmin)
        {
            var parameters = new Dictionary<string, string?>();

            // Deployments are only offered by the direct service. Asking the JSON one would fail, not come back empty.
            if (entityType.Equals("deployment", StringComparison.OrdinalIgnoreCase))
            {
                // The default columns leave out the animal's id, which is the only reliable way to tell whose deployment this is.
                // Ask for it by name; if Movebank refuses the list, fall back to the default columns.
                try
                {
                    var withIds = new Dictionary<string, string?> { ["attributes"] = DeploymentAttributes };
                    var named = await _client.DirectRequest("deployment", studyId, withIds);
                    var namedBytes = await named.Content.ReadAsByteArrayAsync();
                    if (namedBytes.Length > 0) return namedBytes;
                }
                catch (HttpRequestException)
                {
                }

                var direct = await _client.DirectRequest("deployment", studyId, parameters);
                var bytes = await direct.Content.ReadAsByteArrayAsync();
                return bytes.Length > 0 ? bytes : throw new UnauthorizedAccessException("Did not receive valid response from external API");
            }

            // The direct (CSV) service is the one that works for every study; the JSON one rarely does.
            // The JSON service is only worth a second request for administrators, who have access it cannot get otherwise.
            var contentArray = await TryDirectAsync(entityType, studyId, parameters);
            if (contentArray.Length == 0 && isUserAdmin)
            {
                var json = await _client.JsonRequest(studyId, entityType.ToLower(), parameters, isUserAdmin);
                contentArray = await json.Content.ReadAsByteArrayAsync();
            }

            return contentArray.Length > 0
                ? contentArray
                : throw new UnauthorizedAccessException("Did not receive valid response from external API");
        }

        private async Task<byte[]> TryDirectAsync(string entityType, long studyId, Dictionary<string, string?> parameters)
        {
            var response = await _client.DirectRequest(entityType.ToLower(), studyId, parameters);
            return await response.Content.ReadAsByteArrayAsync();
        }

        private static object ParseResponseContent(string entityType, byte[] content) =>
            entityType.ToLowerInvariant() switch
            {
                "study" => ParseEntities<StudyJsonDTO, StudiesRecord>(content),
                "individual" => ParseEntities<IndividualJsonDTO, IndividualRecord>(content),
                "tag" => ParseEntities<TagJsonDTO, TagRecord>(content),
                "deployment" => ParseEntities<DeploymentJsonDTO, DeploymentRecord>(content),
                _ => throw new ArgumentException($"Unsupported entity type: {entityType}", nameof(entityType)),
            };

        // MoveBank answers with JSON when it can and CSV otherwise.
        private static List<TDto> ParseEntities<TDto, TRecord>(byte[] content)
            where TDto : class
            where TRecord : class
        {
            try
            {
                return JsonSerializer.Deserialize<List<TDto>>(content) ?? [];
            }
            catch (System.Text.Json.JsonException)
            {
                return ParseCsvData<TRecord, TDto>(content);
            }
        }

        private static List<TDto> ParseCsvData<TRecord, TDto>(byte[] content)
            where TRecord : class
            where TDto : class
        {
            using var memStream = new MemoryStream(content);
            using var stream = new StreamReader(memStream, Encoding.UTF8);
            using var csvReader = new CsvReader(stream, CultureInfo.InvariantCulture);

            var records = csvReader.GetRecords<TRecord>().AsQueryable();
            return records.ProjectToType<TDto>().ToList();
        }

        private object? SortEntityData(string sortOrder, object data)
        {
            if (data == null)
            {
                return null;
            }

            var sortAscending = sortOrder.Equals("ASC", StringComparison.OrdinalIgnoreCase);

            return data switch
            {
                List<StudyJsonDTO> studies => sortAscending
                    ? studies.OrderBy(s => s.Name).Cast<object>().ToList()
                    : studies.OrderByDescending(s => s.Name).Cast<object>().ToList(),

                List<IndividualJsonDTO> individuals => sortAscending
                    ? individuals.OrderBy(i => i.LocalIdentifier).Cast<object>().ToList()
                    : individuals.OrderByDescending(i => i.LocalIdentifier).Cast<object>().ToList(),

                List<DeploymentJsonDTO> deployments => sortAscending
                    ? deployments.OrderBy(d => d.Id).Cast<object>().ToList()
                    : deployments.OrderByDescending(d => d.Id).Cast<object>().ToList(),

                List<TagJsonDTO> tags => sortAscending
                    ? tags.OrderBy(t => t.LocalIdentifier).Cast<object>().ToList()
                    : tags.OrderByDescending(t => t.LocalIdentifier).Cast<object>().ToList(),

                _ => throw new ArgumentException($"Unsupported data type for sorting: {data.GetType()}", nameof(data))
            };
        }
    }
}
