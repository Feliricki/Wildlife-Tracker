using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using WildlifeTrackerAPI.Mappings;
using WildlifeTrackerAPI.Models;
using WildlifeTrackerAPI.Constants;
using Microsoft.AspNetCore.Authorization;
using WildlifeTrackerAPI.Services;
using CsvHelper;
using System.Text;
using System.Globalization;
using WildlifeTrackerAPI.DTO.MoveBankAttributes;
using Microsoft.EntityFrameworkCore;

namespace WildlifeTrackerAPI.Controllers
{
    [Route("api/[controller]/[action]")]
    [ApiController]
    public class SeedController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly RoleManager<IdentityRole> _roleManager;
        private readonly UserManager<ApplicationUser> _userManager;
        private readonly IWebHostEnvironment _env;
        private readonly IConfiguration _configuration;
        private readonly IMoveBankService _moveBankService;
        private readonly IApiCachingService _cachingService;
        private readonly ILogger<SeedController> _logger;
        public SeedController(
            ApplicationDbContext context,
            RoleManager<IdentityRole> roleManager,
            UserManager<ApplicationUser> userManager,
            IWebHostEnvironment env,
            IConfiguration configuration,
            IMoveBankService moveBankService,
            IApiCachingService cachingService,
            ILogger<SeedController> logger
            )
        {
            _context = context;
            _roleManager = roleManager;
            _userManager = userManager;
            _env = env;
            _configuration = configuration;
            _moveBankService = moveBankService;
            _cachingService = cachingService;
            _logger = logger;
        }

        [HttpPost(Name = "CreateDefaultUser")]
        [Authorize(Roles = $"{RoleNames.Administrator}, {RoleNames.Moderator}")]
        public async Task<IActionResult> CreateDefaultUsers()
        {
            int usersCreated = 0;
            int rolesCreated = 0;
            // First portion will create the default administrator and moderator role if they don't already exist
            if (await _roleManager.FindByNameAsync(RoleNames.Administrator) == null)
            {
                await _roleManager.CreateAsync(new IdentityRole(RoleNames.Administrator));
                rolesCreated++;
            }
    
            if (await _roleManager.FindByNameAsync(RoleNames.Moderator) == null)
            {
                await _roleManager.CreateAsync(new IdentityRole(RoleNames.Moderator));
                rolesCreated++;
            }
            // Creates the actual user if not already present in our database
            var addedUserList = new List<ApplicationUser>();

            if (await _userManager.FindByNameAsync(_configuration["DefaultUser:Username"]!) == null)
            {
                var adminUser = new ApplicationUser()
                {
                    SecurityStamp = Guid.NewGuid().ToString(),
                    UserName = _configuration["DefaultUser:Username"],
                    Email = _configuration["DefaultUser:Email"],
                };
                await _userManager.CreateAsync(adminUser, _configuration["DefaultUser:Password"]!);
                await _userManager.AddToRoleAsync(adminUser, RoleNames.Administrator);
                await _userManager.AddToRoleAsync(adminUser, RoleNames.Moderator);

                adminUser.EmailConfirmed = true;
                adminUser.LockoutEnabled = true;

                addedUserList.Add(adminUser);
                usersCreated++;
            }
            return new JsonResult(new
            {
                UsersCreated = usersCreated,
                RolesCreated = rolesCreated,
                // Not the entities: they carry password hashes and security stamps.
                Users = addedUserList.Select(user => user.UserName)
            });
        }

        // Above this many, losing over half of the public studies is taken to be a bad response from MoveBank.
        private const int MaxUncheckedPublicLosses = 10;
        private const int MaxLicenseTypeLength = 10;
        private const int MaxNameLength = 200;

        [HttpPost(Name = "UpdateStudies")]
        [Authorize(Roles = $"{RoleNames.Administrator}, {RoleNames.Moderator}")]

        public async Task<IActionResult> UpdateStudies()
        {
            try
            {
                _logger.LogInformation("Beginning update to studies database.");
                using var response = await _moveBankService.DirectRequest(entityType: "study", parameters: null, headers: null, authorizedUser: true);
                if (response == null)
                {
                    throw new Exception("Response error");
                }
                using var stream = new StreamReader(await response.Content.ReadAsStreamAsync(), Encoding.UTF8);
                using var csvReader = new CsvReader(stream, CultureInfo.InvariantCulture);

                var records = await csvReader.GetRecordsAsync<StudiesRecord>().ToListAsync();
                // Without license types, every study would be saved as unlicensed.
                if (records.Count == 0 || csvReader.HeaderRecord?.Contains("license_type") != true)
                {
                    return RefuseUpdate("MoveBank's response had no studies or no license types.");
                }

                var existingStudies = await _context.Studies.ToDictionaryAsync(o => o.Id);
                bool IsPublic(Studies study) => study.IHaveDownloadAccess && StudyLicensePolicy.AllowsEveryone(study);
                var publicBefore = existingStudies.Values.Where(IsPublic).ToList();
                var qualifyingIds = new HashSet<long>();

                int rowsSkipped = 0;
                int rowsAdded = 0;
                int rowsRemoved = 0;
                int rowsUpdated = 0;

                foreach (var record in records)
                {
                    if (record is null || string.IsNullOrEmpty(record.Name))
                    {
                        rowsSkipped++;
                        continue;
                    }

                    if (string.IsNullOrEmpty(record.SensorTypeIds) ||
                        !TagTypes.IsLocationSensor(record.SensorTypeIds) ||
                        !record.IHaveDownloadAccess ||
                        !record.ICanSeeData)
                    {
                        rowsSkipped++;
                        continue;
                    }
                    var study = record.ToStudy(MaxNameLength, MaxLicenseTypeLength);

                    qualifyingIds.Add(study.Id);
                    if (existingStudies.TryGetValue(study.Id, out var existingStudy))
                    {
                        var entry = _context.Entry(existingStudy);
                        entry.CurrentValues.SetValues(study);
                        if (entry.State == EntityState.Modified) rowsUpdated++;
                    }
                    else
                    {
                        _context.Studies.Add(study);
                        rowsAdded++;
                    }
                }

                // Hidden rather than deleted, so a study comes back if it qualifies again.
                foreach (var study in existingStudies.Values.Where(o => o.IHaveDownloadAccess && !qualifyingIds.Contains(o.Id)))
                {
                    study.IHaveDownloadAccess = false;
                    rowsRemoved++;
                }

                var publicLost = publicBefore.Count(study => !IsPublic(study));
                if (publicLost > MaxUncheckedPublicLosses && publicLost * 2 > publicBefore.Count)
                {
                    return RefuseUpdate($"It would have hidden {publicLost} of the {publicBefore.Count} public studies.");
                }

                _logger.LogInformation("Committing updated rows to the database.");
                await using var transaction = await _context.Database.BeginTransactionAsync();
                // Study IDs are MoveBank's, and only SQL Server needs telling before it accepts them.
                var needsIdentityInsert = rowsAdded > 0 && _context.Database.IsSqlServer();
                if (needsIdentityInsert) await _context.Database.ExecuteSqlRawAsync("SET IDENTITY_INSERT Studies ON");
                var dbChanges = await _context.SaveChangesAsync();
                _logger.LogInformation("{Changes} total database changes", dbChanges);
                if (needsIdentityInsert) await _context.Database.ExecuteSqlRawAsync("SET IDENTITY_INSERT Studies OFF");
                await transaction.CommitAsync();

                _cachingService.Clear();

                return new JsonResult(new
                {
                    RowsSkipped = rowsSkipped,
                    RowsAdded = rowsAdded,
                    RowsUpdated = rowsUpdated,
                    RowsRemoved = rowsRemoved,
                });


            } catch(Exception err)
            {
                var exceptionDetails = new ProblemDetails
                {
                    Detail = err.Message,
                    Status = StatusCodes.Status500InternalServerError,
                    Type = "https://tools.ietf.org/html/rfc7231#section-6.6.1"
                };
                return StatusCode(StatusCodes.Status500InternalServerError, exceptionDetails);
            }
        }

        private ObjectResult RefuseUpdate(string reason) => Conflict(new ProblemDetails
        {
            Detail = $"Nothing was changed. {reason}",
            Status = StatusCodes.Status409Conflict,
        });
    }
}
