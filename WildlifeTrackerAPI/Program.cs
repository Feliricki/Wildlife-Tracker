using Mapster;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using WildlifeTrackerAPI.Hubs;
using WildlifeTrackerAPI.Mappings;
using WildlifeTrackerAPI.Repositories;
using WildlifeTrackerAPI.Services;
using WildlifeTrackerAPI.Startup;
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

builder.Services.AddCorsPolicies(builder.Configuration);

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

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddHealthChecks();

builder.Services.AddHttpClient<IMoveBankService, MoveBankService>(client =>
{
    client.BaseAddress = new Uri("https://www.movebank.org/movebank/service/");
    client.Timeout = TimeSpan.FromSeconds(20);
});

builder.Services.AddSingleton<IMoveBankTokenProvider, MoveBankTokenProvider>();
builder.Services.AddHttpContextAccessor();

builder.Services.AddDatabase(builder.Configuration, builder.Environment);

builder.Services.AddIdentityAndJwt(builder.Configuration);

builder.Services.AddRateLimiting();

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

builder.Services.AddAwsSecrets(builder.Configuration);

builder.Services.AddSignalRStreaming();

builder.Services.AddCaching();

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
