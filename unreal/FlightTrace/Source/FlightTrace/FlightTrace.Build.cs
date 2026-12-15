using UnrealBuildTool;

public class FlightTrace : ModuleRules
{
    public FlightTrace(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "Json", "CesiumRuntime" });
    }
}
