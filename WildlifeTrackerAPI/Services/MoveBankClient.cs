using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;

namespace WildlifeTrackerAPI.Services
{
    /// <summary>The HTTP side of MoveBank: URL building, our API token, and accepting license terms.</summary>
    public interface IMoveBankClient
    {
        /// <summary>Calls MoveBank's direct-read endpoint, accepting the study's license terms when it asks for that.</summary>
        Task<HttpResponseMessage> DirectRequest(
            string entityType,
            long? studyId = null,
            Dictionary<string, string?>? parameters = null);

        /// <summary>Calls MoveBank's JSON endpoint. Empty content means permission was not granted.</summary>
        Task<HttpResponseMessage> JsonRequest(
            long studyId,
            string entityType,
            Dictionary<string, string?>? parameters = null,
            bool authorizedUser = false);

        /// <summary>Requests the recorded events of the individuals named in the request.</summary>
        Task<HttpResponseMessage> RequestEvents(EventRequest request);
    }

    public class MoveBankClient(
        HttpClient httpClient,
        IMoveBankTokenProvider tokenProvider,
        ILogger<MoveBankClient> logger) : IMoveBankClient
    {
        private const string EventAttributes =
            "individual_local_identifier,tag_local_identifier,timestamp,location_long,location_lat,individual_taxon_canonical_name";

        public Task<HttpResponseMessage> RequestEvents(EventRequest request)
        {
            var options = request.Options;
            var parameters = new Dictionary<string, string?>();

            if (options.MaxEventsPerIndividual is not null)
            {
                parameters.Add("max_events_per_individual", options.MaxEventsPerIndividual.ToString());
            }

            parameters.Add("attributes", EventAttributes);

            if (!string.IsNullOrEmpty(options.EventProfile))
            {
                parameters.Add("event_reduction_profile", options.EventProfile);
            }

            // Unix epoch time. TODO: this comparison looks inverted (the range is only sent when start >= end).
            if (options.TimestampStart >= options.TimestampEnd)
            {
                parameters.Add("timestamp_start", options.TimestampStart.ToString());
                parameters.Add("timestamp_end", options.TimestampEnd.ToString());
            }

            // Without individuals MoveBank would return all publicly available event data.
            if (request.LocalIdentifiers is { Count: > 0 })
            {
                parameters.Add("individual_local_identifier", string.Join(",", request.LocalIdentifiers));
            }

            return DirectRequest("event", request.StudyId, parameters);
        }

        public async Task<HttpResponseMessage> DirectRequest(
            string entityType,
            long? studyId = null,
            Dictionary<string, string?>? parameters = null)
        {
            var uri = await BuildUri("direct-read", entityType, parameters, studyId);

            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            var response = await Send(request, TimeSpan.FromSeconds(20));

            if (!HasLicenseTerms(response) || studyId is null)
            {
                logger.LogDebug("No license terms to accept for this response.");
                return response;
            }

            logger.LogInformation("Accepting license terms for study {StudyId}.", studyId);
            return await AcceptLicense(request, response);
        }

        public async Task<HttpResponseMessage> JsonRequest(
            long studyId,
            string entityType,
            Dictionary<string, string?>? parameters = null,
            bool authorizedUser = false)
        {
            var path = authorizedUser ? "json-auth" : "public/json";
            var uri = await BuildUri(path, entityType, parameters, studyId);

            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            return await Send(request, timeout: null);
        }

        private async Task<string> BuildUri(string path, string entityType, Dictionary<string, string?>? parameters, long? studyId)
        {
            var uri = httpClient.BaseAddress!.OriginalString + path;
            uri = QueryHelpers.AddQueryString(uri, "entity_type", entityType);
            if (studyId is { } id && parameters?.ContainsKey("study_id") != true)
            {
                uri = QueryHelpers.AddQueryString(uri, "study_id", id.ToString());
            }
            if (parameters is not null)
            {
                uri = QueryHelpers.AddQueryString(uri, parameters);
            }

            var secret = await tokenProvider.GetApiToken();
            if (!string.IsNullOrEmpty(secret?.ApiToken))
            {
                uri = QueryHelpers.AddQueryString(uri, "api-token", secret.ApiToken);
            }
            return uri;
        }

        private async Task<HttpResponseMessage> Send(HttpRequestMessage request, TimeSpan? timeout)
        {
            using var cancellation = new CancellationTokenSource();
            if (timeout is { } limit) cancellation.CancelAfter(limit);

            var response = await httpClient.SendAsync(request, cancellation.Token);
            response.EnsureSuccessStatusCode();
            return response;
        }

        private static bool HasLicenseTerms(HttpResponseMessage response) =>
            response.Headers.TryGetValues("Accept-License", out var values) && values.FirstOrDefault() is "true";

        // MoveBank wants the MD5 of the content it just sent back as proof that the terms were seen.
        private async Task<HttpResponseMessage> AcceptLicense(HttpRequestMessage original, HttpResponseMessage response)
        {
            var checksum = MD5.HashData(await response.Content.ReadAsByteArrayAsync());
            var md5 = Convert.ToHexString(checksum);
            var uri = QueryHelpers.AddQueryString(original.RequestUri!.AbsoluteUri, "license-md5", md5);

            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            var accepted = await httpClient.SendAsync(request);
            accepted.EnsureSuccessStatusCode();
            return accepted;
        }
    }
}
