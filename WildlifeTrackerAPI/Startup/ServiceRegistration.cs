using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;
using Amazon.Runtime;
using Amazon.SecretsManager;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Startup;

/// <summary>Service registration, grouped by concern so that Program.cs reads as a list of what the app uses.</summary>
public static class ServiceRegistration
{
    public static IServiceCollection AddCorsPolicies(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddCors(options =>
        {
            // NOTE:Change this in the future
            options.AddPolicy(
                name: "Angular",
                cfg =>
                {
                    cfg.WithOrigins(configuration["AllowedCORS"]!);
                    cfg.AllowAnyHeader();
                    cfg.AllowAnyMethod();
                    cfg.AllowCredentials();
                }
            );

            options.AddPolicy(
                name: "AnyOrigin",
                cfg =>
                {
                    cfg.AllowAnyOrigin();
                    cfg.AllowAnyHeader();
                    cfg.AllowAnyMethod();
                }
            );
        });

        return services;
    }

    public static IServiceCollection AddDatabase(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        services.AddDbContext<ApplicationDbContext>(options =>
        {
            var connectionString = environment.IsDevelopment()
                ? configuration["TestConnectionStrings:DefaultConnection"]
                : configuration["ConnectionStrings:DefaultConnection"];

            if (string.IsNullOrEmpty(connectionString))
            {
                throw new InvalidOperationException("Database connection string is not configured.");
            }

            options.UseSqlServer(
                connectionString,
                optionsBuilder =>
                {
                    optionsBuilder.CommandTimeout(60);
                }
            );
        });

        return services;
    }

    public static IServiceCollection AddIdentityAndJwt(this IServiceCollection services, IConfiguration configuration)
    {
        services
            .AddIdentity<ApplicationUser, IdentityRole>(options =>
            {
                options.Password.RequireDigit = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireUppercase = true;
                options.Password.RequireNonAlphanumeric = true;
                options.Password.RequiredLength = 12;

                options.Lockout.MaxFailedAccessAttempts = 10;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
            })
            .AddEntityFrameworkStores<ApplicationDbContext>();

        // AUTHENTICATION
        services
            .AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme =
                    options.DefaultChallengeScheme =
                    options.DefaultForbidScheme =
                    options.DefaultScheme =
                    options.DefaultSignInScheme =
                    options.DefaultSignOutScheme =
                        JwtBearerDefaults.AuthenticationScheme;
            })
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    RequireExpirationTime = true,
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = configuration["JwtSettings:Issuer"],
                    ValidAudience = configuration["JwtSettings:Audience"],
                    IssuerSigningKey = new SymmetricSecurityKey(
                        System.Text.Encoding.UTF8.GetBytes(
                            configuration["JwtSettings:SecurityKey"]!
                        )
                    ),
                };
            });

        return services;
    }

    public static IServiceCollection AddRateLimiting(this IServiceCollection services)
    {
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = 429;

            options.AddPolicy(
                RateLimitPolicies.Login,
                context => RateLimitPartition.GetFixedWindowLimiter(
                    ClientNetwork(context.Connection.RemoteIpAddress),
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }
                )
            );
            options.OnRejected = async (context, cancellationToken) =>
                await context.HttpContext.Response.WriteAsJsonAsync(
                    new LoginResultDTO { Success = false, Message = "Too many attempts. Try again in a minute." },
                    cancellationToken
                );
        });

        return services;
    }

    public static IServiceCollection AddAwsSecrets(this IServiceCollection services, IConfiguration configuration)
    {
        // Amazon Key Vault Services
        var awsOptions = configuration.GetAWSOptions();

        var accessKey = configuration["AWS:AccessKey"];
        var secretKey = configuration["AWS:SecretKey"];

        if (string.IsNullOrEmpty(accessKey) || string.IsNullOrEmpty(secretKey))
        {
            throw new InvalidOperationException(
                "AWS credentials are not properly configured. Check AWS:AccessKey and AWS:SecretKey settings."
            );
        }

        awsOptions.Credentials = new BasicAWSCredentials(accessKey, secretKey);
        services.AddDefaultAWSOptions(awsOptions);
        services.AddAWSService<IAmazonSecretsManager>();

        return services;
    }

    public static IServiceCollection AddSignalRStreaming(this IServiceCollection services)
    {
        services
            .AddSignalR(options =>
            {
                options.DisableImplicitFromServicesParameters = true;
                // Set up the client to send pings every second.
                options.KeepAliveInterval = TimeSpan.FromSeconds(10);
                options.MaximumParallelInvocationsPerClient = 1;
                options.HandshakeTimeout = TimeSpan.FromSeconds(15);
            })
            .AddMessagePackProtocol(options =>
            {
                options.SerializerOptions = MessagePack.MessagePackSerializerOptions.Standard.WithSecurity(
                    MessagePack.MessagePackSecurity.UntrustedData
                );
            });

        return services;
    }

    public static IServiceCollection AddCaching(this IServiceCollection services)
    {
        services.AddResponseCaching(options =>
        {
            options.MaximumBodySize = 64 * 1024 * 1024; // 64 MB
            options.SizeLimit = 100 * 1024 * 1024; // 100 MB
        });

        services.AddMemoryCache(options =>
        {
            options.SizeLimit = 64 * 1024 * 1024; // Approximate bytes, see ApiCachingService
            options.TrackStatistics = true;
        });

        return services;
    }

    // An IPv6 client usually has a whole /64 to pick addresses from, so that counts as one client.
    private static string ClientNetwork(IPAddress? address)
    {
        if (address is null) return "unknown";
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        return address.AddressFamily == AddressFamily.InterNetworkV6
            ? Convert.ToHexString(address.GetAddressBytes(), 0, 8)
            : address.ToString();
    }
}
