namespace WildlifeTrackerAPI.DummyData;

// The endpoints allow caching for 60 seconds. Both modes share an origin, so without this
// the browser would keep showing dummy studies after switching back to real data.
public class NoStoreStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use((context, nextMiddleware) =>
        {
            context.Response.OnStarting(() =>
            {
                context.Response.Headers.CacheControl = "no-store";
                return Task.CompletedTask;
            });
            return nextMiddleware(context);
        });
        next(app);
    };
}
