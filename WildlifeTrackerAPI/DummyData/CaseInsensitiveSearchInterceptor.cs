using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace WildlifeTrackerAPI.DummyData;

// EF translates string.Contains to instr(), which is case-sensitive in SQLite. SQL Server's
// default collation is not, so without this searching "stork" wouldn't find "Stork".
public class CaseInsensitiveSearchInterceptor : DbConnectionInterceptor
{
    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) =>
        Register(connection);

    public override Task ConnectionOpenedAsync(
        DbConnection connection,
        ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        Register(connection);
        return Task.CompletedTask;
    }

    private static void Register(DbConnection connection) =>
        ((SqliteConnection)connection).CreateFunction(
            "instr",
            (string? text, string? term) => text is null || term is null
                ? (int?)null
                : text.IndexOf(term, StringComparison.OrdinalIgnoreCase) + 1,
            isDeterministic: true);
}
