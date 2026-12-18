using System.Text;
using System.Text.Json;
using Amazon.SecretsManager.Extensions.Caching;
using Amazon.SecretsManager.Model;
using Microsoft.AspNetCore.DataProtection;

namespace WildlifeTrackerAPI.Interfaces
{
    public class KeyDto<T>
    {
        public string KeyType { get; set; } = "";
        public T Data { get; set; } = default!;
    }

    public class MySecretCacheHook : ISecretCacheHook
    {
        private readonly ITimeLimitedDataProtector _dataProtector;
        private readonly ILogger _logger;
        private readonly uint _duration;
        public MySecretCacheHook(
            ITimeLimitedDataProtector dataProtector,
            ILogger logger,
            uint duration=15)
        {
            _dataProtector = dataProtector;
            _logger = logger;
            _duration = duration;
        }

        public object? Get(object cachedObject)
        {
            try
            {
                if (cachedObject is byte[] cachekey)
                {
                    //var x = new Amazon.SecretsManager.Model.DescribeSecretResponse();                
                    var stored = _dataProtector.Unprotect(cachekey);
                    var result = JsonSerializer.Deserialize<KeyDto<object>>(stored);
                    _logger.LogDebug("Retrieving result of type {KeyType}.", result!.KeyType);
                    switch (result!.KeyType)
                    {
                        case "Amazon.SecretsManager.Model.DescribeSecretRequest":
                            var requestData = JsonSerializer.Deserialize<KeyDto<DescribeSecretRequest>>(stored);
                            return requestData!.Data;
                        case "Amazon.SecretsManager.Model.DescribeSecretResponse":
                            var data = JsonSerializer.Deserialize<KeyDto<DescribeSecretResponse>>(stored);
                            return data!.Data;
                        case "Amazon.SecretsManager.Model.GetSecretValueResponse":
                            var responseData = JsonSerializer.Deserialize<KeyDto<GetSecretValueResponse>>(stored);
                            return responseData!.Data;
                        default:
                            return null;
                    }
                }
                else
                {
                    throw new ArgumentNullException(nameof(cachedObject));
                }
            }catch (Exception ex)
            {
                _logger.LogError(ex, "Could not read the secret cache entry.");
                return null;
            }
                   
        }
        public object? Put(object o)
        {           
            try
            {
                _logger.LogDebug("Placing object of type {Type} into cache.", o.GetType());
                var jsonString = o switch
                {
                    DescribeSecretRequest request => JsonSerializer.Serialize(new KeyDto<DescribeSecretRequest>() { KeyType = typeof(DescribeSecretRequest).ToString(), Data = request }),
                    DescribeSecretResponse response => JsonSerializer.Serialize(new KeyDto<DescribeSecretResponse>() { KeyType = typeof(DescribeSecretResponse).ToString(), Data = response }),
                    GetSecretValueResponse response => JsonSerializer.Serialize(new KeyDto<GetSecretValueResponse>() { KeyType = typeof(GetSecretValueResponse).ToString(), Data = response }),
                    _ => throw new ArgumentException("Invalid Object Passed into Cache"),
                };
                var bytes = Encoding.UTF8.GetBytes(jsonString);
                return _dataProtector.Protect(bytes, TimeSpan.FromMinutes((double)_duration));
            }
            catch (Exception err)
            {
                _logger.LogError(err, "Could not write the secret cache entry.");
                return null;
            }
        }
    }
}
