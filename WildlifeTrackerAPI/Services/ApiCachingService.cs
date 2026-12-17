using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace WildlifeTrackerAPI.Services
{
    public class ApiCachingService : IApiCachingService
    {
        private readonly IMemoryCache _memoryCache;
        private long _generation;
        private readonly MemoryCacheEntryOptions _defaultCacheOptions;

        public ApiCachingService(IMemoryCache memoryCache)
        {
            _memoryCache = memoryCache;
            _defaultCacheOptions = new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5),
                SlidingExpiration = TimeSpan.FromMinutes(2)
            };
        }

        public async Task<T> GetOrCreateAsync<T>(string cacheKey, Func<Task<T>> factory, TimeSpan? absoluteExpirationRelativeToNow = null, TimeSpan? slidingExpiration = null)
        {
            // Taken before the factory runs, so data read before a Clear can't be served after it.
            cacheKey = $"{Interlocked.Read(ref _generation)}:{cacheKey}";
            if (_memoryCache.TryGetValue(cacheKey, out T? value)) return value!;
            value = await factory();
            if (value == null) return value!;
            var options = new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = absoluteExpirationRelativeToNow ?? _defaultCacheOptions.AbsoluteExpirationRelativeToNow,
                SlidingExpiration = slidingExpiration ?? _defaultCacheOptions.SlidingExpiration,
                Size = EstimateBytes(cacheKey, value)
            };
            _memoryCache.Set(cacheKey, value, options);
            return value!;
        }

        public void Clear()
        {
            Interlocked.Increment(ref _generation);
            (_memoryCache as MemoryCache)?.Clear();
        }

        // Strings take two bytes a character, and objects roughly twice their JSON. The key counts
        // because callers choose its length.
        private static long EstimateBytes(string key, object value) =>
            2L * (key.Length + (value is string text ? text.Length : JsonSerializer.SerializeToUtf8Bytes(value).Length));
    }
}
