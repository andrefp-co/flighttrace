using UnrealBuildTool;

public class FlightTraceTarget : TargetRules
{
    public FlightTraceTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("FlightTrace");
    }
}
