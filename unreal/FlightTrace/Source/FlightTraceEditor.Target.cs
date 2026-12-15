using UnrealBuildTool;

public class FlightTraceEditorTarget : TargetRules
{
    public FlightTraceEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("FlightTrace");
    }
}
