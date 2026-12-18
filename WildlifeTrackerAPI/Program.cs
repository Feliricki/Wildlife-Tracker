using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;
using Amazon.Runtime;
using Amazon.SecretsManager;
using Mapster;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.Hubs;
using WildlifeTrackerAPI.Mappings;
using WildlifeTrackerAPI.Models;
using WildlifeTrackerAPI.Repositories;
using WildlifeTrackerAPI.Services;
using ExceptionHandlerMiddleware = WildlifeTrackerAPI.Middleware.ExceptionHandlerMiddleware;
#if DEBUG
using WildlifeTrackerAPI.DummyData;
#endif


var builder = WebApplication.CreateBuilder(args);

// DataSource=Fake (the "DummyData" launch profile) serves generated data for offline environments. See DummyData/.
var useDummyData = builder.Configuration["DataSource"] == "Fake";
if (useDummyData)
{
#if DEBUG
    builder.AddDummyDataConfiguration();
#else
    throw new InvalidOperationException("DataSource=Fake requires a Debug build.");
#endif
}
else
{
    builder.Services.AddLogging(option =>
    {
        option.AddApplicationInsights(
            telemetry =>
                telemetry.ConnectionString = builder.Configuration[
                    "Azure:ApplicationInsights:ConnectionString"
                ],
            _ => { }
        );
    });
}

builder.Services.AddCors(options =>
{
    // NOTE:Change this in the future
    options.AddPolicy(
        name: "Angular",
        cfg =>
        {
            cfg.WithOrigins(builder.Configuration["AllowedCORS"]!);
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

builder.Services.AddControllers(options =>
{
    options.CacheProfiles.Add("NoCache", new CacheProfile() { NoStore = true });
    // For responses that depend on the caller's role: no shared caches, and one browser entry per login.
    options.CacheProfiles.Add(
        "Private-60",
        new CacheProfile()
        {
            Location = ResponseCacheLocation.Client,
            Duration = 60,
            VaryByHeader = "Authorization",
        }
    );
    options.CacheProfiles.Add(
        "5-Minutes",
        new CacheProfile() { Location = ResponseCacheLocation.Any, Duration = 60 * 5 }
    );
});

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddHealthChecks();

// Custom Services
//builder.Services.AddTransient<IMoveBankService, MoveBankService>();
builder.Services.AddHttpClient<IMoveBankService, MoveBankService>(client =>
{
    client.BaseAddress = new Uri("https://www.movebank.org/movebank/service/");
    client.Timeout = TimeSpan.FromSeconds(20);
});

builder.Services.AddSingleton<IMoveBankTokenProvider, MoveBankTokenProvider>();
builder.Services.AddHttpContextAccessor();

builder.Services.AddDbContext<ApplicationDbContext>(options =>
{
    var connectionString = builder.Environment.IsDevelopment()
        ? builder.Configuration["TestConnectionStrings:DefaultConnection"]
        : builder.Configuration["ConnectionStrings:DefaultConnection"];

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

builder
    .Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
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
builder
    .Services.AddAuthentication(options =>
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
            ValidIssuer = builder.Configuration["JwtSettings:Issuer"],
            ValidAudience = builder.Configuration["JwtSettings:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                System.Text.Encoding.UTF8.GetBytes(
                    builder.Configuration["JwtSettings:SecurityKey"]!
                )
            ),
        };
    });

builder.Services.AddRateLimiter(options =>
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

// Cloudflare -> nginx (this machine) -> here. Only loopback is believed, and only for the last hop,
// so nginx has to restore the visitor from CF-Connecting-IP (real_ip module) before forwarding it.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor
);

builder.Services.AddMapster();
builder.Services.RegisterMapsterConfiguration();

builder.Services.AddSingleton<IAutoCompleteService, AutoCompleteService>();

builder.Services.AddDataProtection();
builder.Services.AddScoped<JwtHandler>();

// Amazon Key Vault Services
var awsOptions = builder.Configuration.GetAWSOptions();

var accessKey = builder.Configuration["AWS:AccessKey"];
var secretKey = builder.Configuration["AWS:SecretKey"];

if (string.IsNullOrEmpty(accessKey) || string.IsNullOrEmpty(secretKey))
{
    throw new InvalidOperationException(
        "AWS credentials are not properly configured. Check AWS:AccessKey and AWS:SecretKey settings."
    );
}

awsOptions.Credentials = new BasicAWSCredentials(accessKey, secretKey);
builder.Services.AddDefaultAWSOptions(awsOptions);
builder.Services.AddAWSService<IAmazonSecretsManager>();

builder
    .Services.AddSignalR(options =>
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

builder.Services.AddResponseCaching(options =>
{
    options.MaximumBodySize = 64 * 1024 * 1024; // 64 MB
    options.SizeLimit = 100 * 1024 * 1024; // 100 MB
});

builder.Services.AddMemoryCache(options =>
{
    options.SizeLimit = 64 * 1024 * 1024; // Approximate bytes, see ApiCachingService
    options.TrackStatistics = true;
});

builder.Services.AddScoped<IStudyRepository, StudyRepository>();
builder.Services.AddSingleton<IApiCachingService, ApiCachingService>();

#if DEBUG
// Must stay after the real registrations, because it replaces some of them.
if (useDummyData)
    builder.UseDummyDataServices();
#endif

var app = builder.Build();

app.UseForwardedHeaders();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.Use(
        async (context, next) =>
        {
            // Prevent click hijacking
            context.Response.Headers.Append("X-Frame-Options", "sameorigin");
            context.Response.Headers.Append("X-XSS-Protection", "1; mode=block");
            context.Response.Headers.Append("X-Content-Type-Options", "nosniff");
            // Prevents XSS attacks
            context.Response.Headers.Append("Content-Security-Policy", "default-src 'self' ;");
            context.Response.Headers.Append("Referrer-Policy", "strict-origin");
            //
            await next();
        }
    );
}

app.UseHttpsRedirection();

app.UseMiddleware<ExceptionHandlerMiddleware>();

app.UseRouting();

app.UseCors("Angular");

app.UseWebSockets();

app.UseAuthentication();
app.UseAuthorization();

app.UseRateLimiter();

app.MapControllers().RequireCors("Angular");
app.MapHub<MoveBankHub>(
        "/api/MoveBank-Hub",
        options =>
        {
            options.AllowStatefulReconnects = true;
            options.TransportMaxBufferSize = 1024 * 1024;
        }
    )
    .RequireCors("Angular");

app.Run();

// An IPv6 client usually has a whole /64 to pick addresses from, so that counts as one client.
static string ClientNetwork(IPAddress? address)
{
    if (address is null) return "unknown";
    if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
    return address.AddressFamily == AddressFamily.InterNetworkV6
        ? Convert.ToHexString(address.GetAddressBytes(), 0, 8)
        : address.ToString();
}
