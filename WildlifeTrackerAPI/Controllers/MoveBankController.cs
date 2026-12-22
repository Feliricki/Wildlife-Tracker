using MapsterMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using WildlifeTrackerAPI.Attributes;
using WildlifeTrackerAPI.Attributes.MoveBank;
using WildlifeTrackerAPI.Constants;
using WildlifeTrackerAPI.DTO;
using WildlifeTrackerAPI.DTO.MoveBank;
using WildlifeTrackerAPI.Models;
using WildlifeTrackerAPI.Services;
using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using WildlifeTrackerAPI.Enums;
using System.Text.Json.Serialization;

namespace WildlifeTrackerAPI.Controllers
{
    [Route("api/[controller]/[action]")]
    [ApiController]
    public class MoveBankController : ControllerBase
    {
        private readonly IMoveBankService _moveBankService;
        private readonly UserManager<ApplicationUser> _userManager;

        public MoveBankController(
            IMoveBankService moveBankService,
            UserManager<ApplicationUser> userManager)
        {
            _moveBankService = moveBankService;
            _userManager = userManager;
        }

        // GET: api/<MoveBankController>
        [HttpGet(Name = "GetStudy")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<ActionResult<StudyDTO>> GetStudy(long studyId)
        {
            var studyDto = await _moveBankService.GetStudyAsync(studyId, User.IsInRole(RoleNames.Administrator));
            if (studyDto is null)
            {
                return Unauthorized("User is not authorized to view this study.");
            }
            return Ok(studyDto);
        }

        [HttpGet(Name = "GetStudies")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<ActionResult<PagedResult<StudyDTO>>> GetStudies(
            int pageIndex = 0,
            [Range(1, 50)] int pageSize = 10,
            string? sortColumn = "Name",
            string? sortOrder = "ASC",
            string? filterColumn = null,
            string? filterQuery = null,
            [StringLength(100)] string? taxon = null,
            [StringLength(100)] string? sensor = null)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _moveBankService.GetStudiesAsync(
                pageIndex,
                pageSize,
                sortColumn,
                sortOrder,
                filterColumn,
                filterQuery,
                User.IsInRole(RoleNames.Administrator),
                taxon,
                sensor);

            return Ok(result);
        }

        /// <summary>The species and sensors to filter the study list by.</summary>
        [HttpGet(Name = "GetStudyFacets")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<ActionResult<StudyFacets>> GetStudyFacets()
        {
            return Ok(await _moveBankService.GetStudyFacetsAsync(User.IsInRole(RoleNames.Administrator)));
        }

        [HttpGet(Name = "GetAllStudies")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<IActionResult> GetAllStudies(bool geojsonFormat = false)
        {
            var result = await _moveBankService.GetAllStudiesAsync(User.IsInRole(RoleNames.Administrator), geojsonFormat);
            return Ok(result);
        }

        /// <summary>
        /// Which optional columns the study's events have, so the page can say what a study records before anything is loaded.
        /// The answer is kept by the service for hours, so choosing the same study again asks Movebank for nothing.
        /// </summary>
        [HttpGet(Name = "GetEventAttributes")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<IActionResult> GetEventAttributes([Required] long studyId)
        {
            if (!await _moveBankService.CanAccessStudyAsync(studyId, User.IsInRole(RoleNames.Administrator)))
            {
                return Unauthorized("User is not authorized to view this study.");
            }
            var attributes = await _moveBankService.GetOptionalEventAttributesAsync(studyId);
            return Ok(new
            {
                groundSpeed = attributes.Contains("ground_speed"),
                altitude = attributes.Any(name => name.StartsWith("height_above_", StringComparison.Ordinal)),
            });
        }

        [HttpGet(Name = "GetJsonData")]
        [ResponseCache(CacheProfileName = "Private-60")]
        public async Task<IActionResult> GetJsonData(
            [Required][EntityTypeValidator] string entityType,
            [Required] long studyId,
            [SortOrderValidator] string sortOrder = "ASC")
        {
            if (!await _moveBankService.CanAccessStudyAsync(studyId, User.IsInRole(RoleNames.Administrator)))
            {
                return Unauthorized("User is not authorized to view this study.");
            }
            var jsonString = await _moveBankService.GetJsonDataAsync(entityType, studyId, sortOrder, User.IsInRole(RoleNames.Administrator));
            return Content(jsonString, "application/json");
        }
    }
}
