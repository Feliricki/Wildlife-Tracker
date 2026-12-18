using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using WildlifeTrackerAPI.Models;
using System.IdentityModel.Tokens.Jwt;
using WildlifeTrackerAPI.Services;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.Constants;

namespace WildlifeTrackerAPI.Controllers
{
    [Route("api/[controller]/[action]")]
    [ApiController]
    public class AccountController(
        ApplicationDbContext context,
        ILogger<AccountController> logger,
        UserManager<ApplicationUser> userManager,
        RoleManager<IdentityRole> roleManager,
        JwtHandler jwtHandler) : ControllerBase
    {
        // TODO - Implement Class
        private readonly ApplicationDbContext _context = context;
        private readonly ILogger<AccountController> _logger = logger;
        private readonly UserManager<ApplicationUser> _userManager = userManager;
        private readonly RoleManager<IdentityRole> _roleManager = roleManager;
        private readonly JwtHandler _jwtHandler = jwtHandler;

        [HttpPost(Name = "Login")]
        [EnableRateLimiting(RateLimitPolicies.Login)]
        [ResponseCache(CacheProfileName = "NoCache")]
        public async Task<ActionResult<LoginResultDTO>> Login(LoginRequestDTO loginRequest)
        {
            var user = await _userManager.FindByNameAsync(loginRequest.UserName)
                ?? await _userManager.FindByEmailAsync(loginRequest.UserName);

            if (user is null || await _userManager.IsLockedOutAsync(user))
            {
                // Hash anyway, so these don't answer much faster than a wrong password.
                _userManager.PasswordHasher.HashPassword(user ?? new ApplicationUser(), loginRequest.Password);
                return LoginFailed();
            }

            // Count the attempt before checking it. Of several simultaneous attempts only one can save
            // the count, so guessing in parallel doesn't get around the lockout.
            if (!(await _userManager.AccessFailedAsync(user)).Succeeded
                || !await _userManager.CheckPasswordAsync(user, loginRequest.Password))
            {
                return LoginFailed();
            }

            await _userManager.ResetAccessFailedCountAsync(user);
            // Counting this attempt locks the account if it was the last one allowed.
            if (await _userManager.IsLockedOutAsync(user))
            {
                await _userManager.SetLockoutEndDateAsync(user, null);
            }

            var sessionToken = await _jwtHandler.GetTokenAsync(user);
            return Ok(new LoginResultDTO()
            {
                Success = true,
                Message = "Login successful",
                Roles = await _jwtHandler.GetRolesFromUserAsync(user),
                Token = new JwtSecurityTokenHandler().WriteToken(sessionToken),
            });
        }

        private UnauthorizedObjectResult LoginFailed() => Unauthorized(new LoginResultDTO()
        {
            Success = false,
            Message = "Invalid username or password.",
        });

        [HttpPost(Name = "Register")]
        [ResponseCache(CacheProfileName = "NoCache")]
        public async Task<IActionResult> Register(RegisterDTO registerDTO)
        {
            await Task.Delay(1000);
            throw new NotImplementedException();
        }


        [HttpGet(Name = "IsAdmin")]
        [ResponseCache(CacheProfileName = "NoCache")]
        public async Task<ActionResult<bool>> IsAdmin([FromHeader(Name = "Authorization")] string authToken)
        {
            try
            {
                List<string> roles = await _jwtHandler.GetRolesFromToken(authToken);
                return roles.Contains(RoleNames.Administrator);
            }
            catch (Exception)
            {
                return false;
            }
        }
    }
}
