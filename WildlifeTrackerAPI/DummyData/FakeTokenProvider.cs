using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.Services;

namespace WildlifeTrackerAPI.DummyData;

public class FakeTokenProvider : IMoveBankTokenProvider
{
    public Task<ApiTokenResultDTO?> GetApiToken() =>
        Task.FromResult<ApiTokenResultDTO?>(new ApiTokenResultDTO { ApiToken = "dummy", Login = "dummy" });
}
