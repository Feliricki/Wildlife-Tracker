using System.Linq.Expressions;

namespace WildlifeTrackerAPI.Models;

/// <summary>Which studies anyone may view; administrators may view the rest.</summary>
public static class StudyLicensePolicy
{
    private static readonly string[] OpenLicenses = ["CC_0", "CC_BY", "CC_BY_NC"];

    /// <summary>For database queries. The three comparisons are spelled out so EF can translate them.</summary>
    public static readonly Expression<Func<Studies, bool>> IsOpen =
        study => study.LicenseType == "CC_0" || study.LicenseType == "CC_BY" || study.LicenseType == "CC_BY_NC";

    private static readonly Func<Studies, bool> IsOpenCompiled = IsOpen.Compile();

    public static bool AllowsEveryone(Studies study) => IsOpenCompiled(study);
}
