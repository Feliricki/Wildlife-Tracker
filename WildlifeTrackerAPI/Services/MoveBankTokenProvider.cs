using Amazon.SecretsManager;
using Amazon.SecretsManager.Extensions.Caching;
using Amazon.SecretsManager.Model;
using Microsoft.AspNetCore.DataProtection;
using System.Globalization;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.Interfaces;
using JsonSerializer = System.Text.Json.JsonSerializer;

namespace WildlifeTrackerAPI.Services
{
    public interface IMoveBankTokenProvider
    {
        Task<ApiTokenResultDTO?> GetApiToken();
    }

    // Reads the MoveBank API token from AWS Secrets Manager, rotating it once it expires.
    // Registered as a singleton, because it holds the cached token.
    //
    // SecretsManagerCache isn't used for the caching: version 2.0.0 keeps serving an expired token
    // until its TTL is up, and one dropped connection breaks it for that long. Here only a token
    // known to be valid is cached, and never past its own expiry.
    public class MoveBankTokenProvider : IMoveBankTokenProvider
    {
        private readonly IConfiguration _configuration;
        private readonly IAmazonSecretsManager _amazonSecretsManager;
        private readonly IDataProtectionProvider _provider;
        private readonly ITimeLimitedDataProtector _protector;
        private readonly SecretCacheConfiguration _secretConfiguration;
        private readonly SemaphoreSlim _loadLock = new(1, 1);
        private volatile CachedToken? _cachedToken;

        // Also the longest it takes to notice a token that was rotated outside of this app.
        private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(15);

        private sealed record CachedToken(string ProtectedSecret, DateTime ExpiresUtc);

        public MoveBankTokenProvider(
            IConfiguration configuration,
            IAmazonSecretsManager amazonSecretsManager,
            IDataProtectionProvider provider,
            ILogger<MoveBankTokenProvider> logger)
        {
            _configuration = configuration;
            _amazonSecretsManager = amazonSecretsManager;
            _provider = provider;

            _protector = _provider.CreateProtector("API Token").ToTimeLimitedDataProtector();
            _secretConfiguration = new SecretCacheConfiguration
            {
                VersionStage = "AWSCURRENT",
                Client = _amazonSecretsManager,
                CacheHook = new MySecretCacheHook(_protector, logger)
            };
        }

        public async Task<ApiTokenResultDTO?> GetApiToken()
        {
            if (GetCachedToken() is { } cached)
            {
                return cached;
            }

            // One caller loads or rotates the token, and the others wait to use its result.
            await _loadLock.WaitAsync();
            try
            {
                return GetCachedToken() ?? await LoadToken();
            }
            finally
            {
                _loadLock.Release();
            }
        }

        private ApiTokenResultDTO? GetCachedToken()
        {
            var cached = _cachedToken;
            if (cached is null || cached.ExpiresUtc <= DateTime.UtcNow)
            {
                return null;
            }

            return JsonSerializer.Deserialize<ApiTokenResultDTO>(_protector.Unprotect(cached.ProtectedSecret));
        }

        private void CacheToken(string secret, DateTime tokenExpiration)
        {
            var cacheUntil = DateTime.UtcNow + CacheDuration;
            var tokenExpiresUtc = tokenExpiration.ToUniversalTime();

            _cachedToken = new CachedToken(
                _protector.Protect(secret),
                tokenExpiresUtc < cacheUntil ? tokenExpiresUtc : cacheUntil);
        }

        // A new SecretCacheItem each time, so this always reads the current version from AWS.
        private Task<GetSecretValueResponse> ReadSecret()
        {
            var secret = new SecretCacheItem(
                _configuration["ConnectionStrings:AWSKeyVault2ARN"],
                _amazonSecretsManager,
                _secretConfiguration);

            return secret.GetSecretValue(CancellationToken.None);
        }

        private async Task<ApiTokenResultDTO?> LoadToken()
        {
            var secretValue = await ReadSecret();
            var secretObj = JsonSerializer.Deserialize<ApiTokenResultDTO>(secretValue.SecretString);
            var expirationDate = GetDateTime(secretObj?.ExpirationDate!);

            if (expirationDate != null && expirationDate > DateTime.Now)
            {
                CacheToken(secretValue.SecretString, expirationDate.Value);
                return secretObj;
            }            

            var rotationRequest = new RotateSecretRequest()
            {
                SecretId = "MoveBankSecrets",
                RotateImmediately = true,                
            };

            await _amazonSecretsManager.RotateSecretAsync(rotationRequest);            

            // Not cached here: rotation is asynchronous, so this may still be the expired token.
            // The next call reads it again and caches it once it is valid.
            secretValue = await ReadSecret();

            secretObj = JsonSerializer.Deserialize<ApiTokenResultDTO>(secretValue.SecretString)!;

            return secretObj;
        }
                
        // TODO: This method assumes the timezone is CET/CEST and will not work correctly for other timezones.
        // It needs to be updated to handle timezones dynamically.
        public DateTime? GetDateTime(string? dateString)
        {
            if (dateString is null)
            {
                return null;
            }
            // This method is still hardcoded.
            // The default timezone is CET.
            var tokens = dateString.Split(' ');
            var timeZone = tokens[4];
            var offset = "+1";
            if (timeZone == "CEST")
            {
                offset = "+2";
            }

            //var newDataString = dateString.Replace(timeZone, "+1");
            var newDateString = dateString.Replace(timeZone, offset);
            const string formatString = $"ddd MMM dd HH:mm:ss z yyyy";
            if (DateTime.TryParseExact(newDateString, formatString, null, DateTimeStyles.None, out var result))
            {
                return result;
            }
            else
            {
                return null;
            }
        }
    }
}
