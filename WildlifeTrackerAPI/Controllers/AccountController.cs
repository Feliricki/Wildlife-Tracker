using Microsoft.AspNetCore.Authorization;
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
        UserManager<ApplicationUser> userManager,
        JwtTokenService jwtHandler) : ControllerBase
    {
        private readonly UserManager<ApplicationUser> _userManager = userManager;
        private readonly JwtTokenService _jwtHandler = jwtHandler;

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

        /// <summary>True when the request carries a valid token of an administrator. Anyone else just gets false.</summary>
        [HttpGet(Name = "IsAdmin")]
        [AllowAnonymous]
        [ResponseCache(CacheProfileName = "NoCache")]
        public ActionResult<bool> IsAdmin() => User.IsInRole(RoleNames.Administrator);
    }
}
