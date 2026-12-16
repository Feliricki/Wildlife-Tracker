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
    public class MoveBankTokenProvider : IMoveBankTokenProvider
    {
        private readonly IConfiguration _configuration;
        private readonly IAmazonSecretsManager _amazonSecretsManager;
        private readonly IDataProtectionProvider _provider;
        private readonly ITimeLimitedDataProtector _protector;
        private readonly SecretsManagerCache _secretsCache;

        public MoveBankTokenProvider(
            IConfiguration configuration,
            IAmazonSecretsManager amazonSecretsManager,
            IDataProtectionProvider provider)
        {
            _configuration = configuration;
            _amazonSecretsManager = amazonSecretsManager;
            _provider = provider;

            _protector = _provider.CreateProtector("API Token").ToTimeLimitedDataProtector();
            uint durationMinutes = 1;
            _secretsCache = new SecretsManagerCache(
                _amazonSecretsManager,
                new SecretCacheConfiguration
                {
                    CacheItemTTL = durationMinutes,
                    MaxCacheSize = 1024,
                    VersionStage = "AWSCURRENT",
                    Client = _amazonSecretsManager,
                    CacheHook = new MySecretCacheHook(_protector, durationMinutes)
                });
        }

        public async Task<ApiTokenResultDTO?> GetApiToken()
        {
            var secretCache = _secretsCache.GetCachedSecret(_configuration["ConnectionStrings:AWSKeyVault2ARN"]);
            var secretValue = await secretCache.GetSecretValue(CancellationToken.None);


            var secretObj = JsonSerializer.Deserialize<ApiTokenResultDTO>(secretValue.SecretString);
            var expirationDate = GetDateTime(secretObj?.ExpirationDate!);

            if (expirationDate != null && expirationDate > DateTime.Now)
            {
                return secretObj;
            }            

            var rotationRequest = new RotateSecretRequest()
            {
                SecretId = "MoveBankSecrets",
                RotateImmediately = true,                
            };

            await _amazonSecretsManager.RotateSecretAsync(rotationRequest);            

            secretCache = _secretsCache.GetCachedSecret(_configuration["ConnectionStrings:AWSKeyVault2ARN"]);
            secretValue = await secretCache.GetSecretValue(CancellationToken.None);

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
