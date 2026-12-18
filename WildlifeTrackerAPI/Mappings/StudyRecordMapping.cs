using WildlifeTrackerAPI.DTO.MoveBankAttributes;
using WildlifeTrackerAPI.Models;

namespace WildlifeTrackerAPI.Mappings;

public static class StudyRecordMapping
{
    /// <summary>
    /// Copies a row of MoveBank's study listing into our table's shape. Missing text becomes empty, missing numbers zero.
    /// </summary>
    public static Studies ToStudy(this StudiesRecord record, int maxNameLength, int maxLicenseTypeLength) => new()
    {
        Acknowledgements = record.Acknowledgements ?? "",
        Citation = record.Citation ?? "",
        GoPublicDate = record.GoPublicDate,
        GrantsUsed = record.GrantsUsed ?? "",
        IAmOwner = record.IAmOwner,
        Id = record.Id,
        IsTest = record.IsTest,
        LicenseTerms = record.LicenseTerms ?? "",
        // Blank, not cut short: a shortened license could read as an open one.
        LicenseType = record.LicenseType is { } license && license.Length <= maxLicenseTypeLength ? license : "",
        MainLocationLat = record.MainLocationLat ?? "",
        MainLocationLon = record.MainLocationLon ?? "",
        Name = (record.Name ?? "").Length > maxNameLength ? record.Name![..maxNameLength] : record.Name ?? "",
        NumberOfDeployments = record.NumberOfDeployments ?? 0,
        NumberOfIndividuals = record.NumberOfIndividuals ?? 0,
        NumberOfTags = record.NumberOfTags ?? 0,
        PrincipalInvestigatorAddress = record.PrincipalInvestigatorAddress ?? "",
        PrincipalInvestigatorEmail = record.PrincipalInvestigatorEmail ?? "",
        PrincipalInvestigatorName = record.PrincipalInvestigatorName ?? "",
        StudyObjective = record.StudyObjective ?? "",
        StudyType = record.StudyType ?? "",
        SuspendLicenseTerms = record.SuspendLicenseTerms,
        ICanSeeData = record.ICanSeeData,
        ThereAreDataWhichICannotSee = record.ThereAreDataWhichICannotSee,
        IHaveDownloadAccess = record.IHaveDownloadAccess,
        IAmCollaborator = record.IAmCollaborator,
        StudyPermission = record.StudyPermission ?? "",
        TimeStampFirstDeployedLocation = record.TimeStampFirstDeployedLocation,
        TimeStampLastDeployedLocation = record.TimeStampLastDeployedLocation,
        NumberOfDeployedLocations = record.NumberOfDeployedLocations ?? 0,
        TaxonIds = record.TaxonIds ?? "",
        SensorTypeIds = record.SensorTypeIds ?? "",
        ContactPersonName = record.ContactPersonName ?? "",
    };
}
