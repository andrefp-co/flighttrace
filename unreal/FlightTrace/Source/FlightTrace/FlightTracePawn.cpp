#include "FlightTracePawn.h"
#include "Camera/CameraComponent.h"
#include "CesiumGeoreference.h"
#include "Components/SceneComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"
#include "Serialization/JsonSerializer.h"

AFlightTracePawn::AFlightTracePawn()
{
    PrimaryActorTick.bCanEverTick = true;
    AutoPossessPlayer = EAutoReceiveInput::Player0;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Airframe")));
    auto* Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("FlightDeck"));
    Camera->SetupAttachment(RootComponent);
    Camera->SetFieldOfView(76);
    Camera->SetRelativeRotation(FRotator(-14,0,0));
}

bool AFlightTracePawn::LoadRecording()
{
    const FString File = FPaths::ProjectSavedDir() / TEXT("FlightTrace.json");
    const int64 Size = IFileManager::Get().FileSize(*File);
    FString Data;
    if (Size <= 0 || Size > 32*1024*1024 || !FFileHelper::LoadFileToString(Data,*File)) return false;
    TSharedPtr<FJsonObject> Doc;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Data),Doc) || !Doc) return false;
    FString Schema;
    const TArray<TSharedPtr<FJsonValue>>* Rows = nullptr;
    if (!Doc->TryGetStringField(TEXT("schema"),Schema) || Schema != TEXT("swort.ue.1")
        || !Doc->TryGetArrayField(TEXT("frames"),Rows) || Rows->Num()<2 || Rows->Num()>36000) return false;

    TArray<FSample> Parsed;
    for (const auto& Row : *Rows)
    {
        if (!Row || Row->Type != EJson::Object) return false;
        const auto& Obj = Row->AsObject();
        auto Read = [&](const TCHAR* Key, double& V) {
            return Obj->TryGetNumberField(Key,V) && FMath::IsFinite(V);
        };
        double T,Lat,Lon,H,Y,P,R;
        if (!Read(TEXT("time"),T) || !Read(TEXT("lat"),Lat) || !Read(TEXT("lon"),Lon)
            || !Read(TEXT("alt"),H) || !Read(TEXT("heading"),Y)
            || !Read(TEXT("pitch"),P) || !Read(TEXT("bank"),R)
            || T<0 || (!Parsed.IsEmpty() && T<=Parsed.Last().Seconds)
            || FMath::Abs(Lat)>90 || FMath::Abs(Lon)>180 || FMath::Abs(H)>100000
            || FMath::Abs(Y)>360 || FMath::Abs(P)>90 || FMath::Abs(R)>180) return false;
        Parsed.Add(FSample{T,FVector(Lon,Lat,H),FRotator(P,Y-90,R).Quaternion()});
    }
    Samples=MoveTemp(Parsed);
    return true;
}

void AFlightTracePawn::BeginPlay()
{
    Super::BeginPlay();
    Geo=ACesiumGeoreference::GetDefaultGeoreference(this);
    if (!Geo.IsValid() || !LoadRecording())
    {
        UE_LOG(LogTemp,Error,TEXT("SWORT: Check Cesium georeference and Saved/FlightTrace.json"));
        SetActorTickEnabled(false);
        return;
    }
    RestartReplay();
}

void AFlightTracePawn::RestartReplay()
{
    if (Samples.Num()<2 || !Geo.IsValid()) return;
    Cursor=0;
    ClockSeconds=Samples[0].Seconds;
    ApplyPose();
}

void AFlightTracePawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (Samples.Num()<2 || !Geo.IsValid()) return;
    ClockSeconds=FMath::Min(Samples.Last().Seconds,ClockSeconds+DeltaSeconds*FMath::Max(0.f,PlaybackRate));
    while (Cursor+2<Samples.Num() && Samples[Cursor+1].Seconds<=ClockSeconds) ++Cursor;
    ApplyPose();
}

void AFlightTracePawn::ApplyPose()
{
    const FSample& A=Samples[Cursor];
    const FSample& B=Samples[Cursor+1];
    const double U=(ClockSeconds-A.Seconds)/(B.Seconds-A.Seconds);
    FVector Location=FMath::Lerp(A.LLH,B.LLH,U);
    Location.X=FMath::UnwindDegrees(A.LLH.X+U*FMath::FindDeltaAngleDegrees(A.LLH.X,B.LLH.X));
    Location.Z+=EllipsoidOffsetMeters;
    const FVector Pos=Geo->TransformLongitudeLatitudeHeightPositionToUnreal(Location);
    const FRotator ESU=FQuat::Slerp(A.Attitude,B.Attitude,U).Rotator();
    SetActorLocationAndRotation(Pos,Geo->TransformEastSouthUpRotatorToUnreal(ESU,Pos));
}
