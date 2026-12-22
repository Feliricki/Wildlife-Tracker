using System.ComponentModel.DataAnnotations;

namespace WildlifeTrackerAPI.Attributes.MoveBank
{
    public class EntityTypeValidatorAttribute : ValidationAttribute
    {
        public string[] AllowedValues { get; set; } = new string[] { 
            "study","individual", "tag", "deployment", string.Empty };

        public EntityTypeValidatorAttribute(): base("Invalid entity type.") { }

        protected override ValidationResult? IsValid(object? value, ValidationContext validationContext)
        {
            //var strValue = value as string;
            if (value is string strValue && !string.IsNullOrEmpty(strValue) && AllowedValues.Contains(strValue.ToLower()))
            {
                return ValidationResult.Success;
            }
            return new ValidationResult(ErrorMessage);
        }
    }
}
