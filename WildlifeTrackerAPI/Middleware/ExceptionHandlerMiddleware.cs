using Microsoft.AspNetCore.Mvc;

namespace WildlifeTrackerAPI.Middleware
{
    /// <summary>
    /// Turns an unhandled exception into a generic 500. The details go to the log, with a trace id the client can
    /// quote. The exception message only reaches the response in development: it can contain SQL, paths and URLs.
    /// </summary>
    public class ExceptionHandlerMiddleware(
        RequestDelegate next,
        ILogger<ExceptionHandlerMiddleware> logger,
        IHostEnvironment environment)
    {
        public async Task InvokeAsync(HttpContext context)
        {
            try
            {
                await next(context);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "An unhandled exception has occurred. Trace id {TraceId}.", context.TraceIdentifier);

                if (context.Response.HasStarted)
                {
                    // Too late to change the status or body.
                    throw;
                }

                context.Response.Clear();
                context.Response.StatusCode = StatusCodes.Status500InternalServerError;
                await context.Response.WriteAsJsonAsync(
                    new ProblemDetails
                    {
                        Status = StatusCodes.Status500InternalServerError,
                        Title = "An unexpected error occurred.",
                        Detail = environment.IsDevelopment() ? ex.Message : null,
                        Extensions = { ["traceId"] = context.TraceIdentifier },
                    },
                    options: null,
                    contentType: "application/problem+json");
            }
        }
    }
}
