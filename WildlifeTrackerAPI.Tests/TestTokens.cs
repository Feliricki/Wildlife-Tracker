using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace WildlifeTrackerAPI.Tests;

public static class TestTokens
{
    public static string Create(IConfiguration configuration, string role, TimeSpan? lifetime = null, string? signingKey = null)
    {
        var key = new SymmetricSecurityKey(
            Encoding.UTF8.GetBytes(signingKey ?? configuration["JwtSettings:SecurityKey"]!));

        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            issuer: configuration["JwtSettings:Issuer"],
            audience: configuration["JwtSettings:Audience"],
            claims: [new Claim(ClaimTypes.Role, role)],
            expires: DateTime.UtcNow + (lifetime ?? TimeSpan.FromMinutes(5)),
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256)));
    }
}
