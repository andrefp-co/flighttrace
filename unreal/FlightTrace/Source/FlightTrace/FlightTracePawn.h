#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Pawn.h"
#include "FlightTracePawn.generated.h"

class ACesiumGeoreference;

UCLASS()
class FLIGHTTRACE_API AFlightTracePawn : public APawn
{
    GENERATED_BODY()
public:
    AFlightTracePawn();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Replay")
    double EllipsoidOffsetMeters = 0;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Replay", meta=(ClampMin="0"))
    float PlaybackRate = 1;
    UFUNCTION(BlueprintCallable, Category="Replay")
    void RestartReplay();
private:
    struct FSample {
        double Seconds;
        FVector LLH;
        FQuat Attitude;
    };
    TArray<FSample> Samples;
    TWeakObjectPtr<ACesiumGeoreference> Geo;
    int32 Cursor = 0;
    double ClockSeconds = 0;
    bool LoadRecording();
    void ApplyPose();
};
