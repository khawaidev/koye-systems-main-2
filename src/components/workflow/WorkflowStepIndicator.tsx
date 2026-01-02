import { Bone, Box, Check, Download, Image, Layers, Lock, MessageSquare, Music, Palette, Play, Wrench } from "lucide-react"
import React, { useRef } from "react"
import { cn } from "../../lib/utils"

export type WorkflowStage = "chat" | "images" | "model" | "texture" | "rig" | "animate" | "audio" | "export" | "build" | "sprites"

interface WorkflowStep {
  key: WorkflowStage
  label: string
  icon: React.ReactNode
  requiresAuth?: boolean
}

const steps3D: WorkflowStep[] = [
  { key: "chat", label: "Chat", icon: <MessageSquare className="h-5 w-5" />, requiresAuth: false },
  { key: "images", label: "Images", icon: <Image className="h-5 w-5" />, requiresAuth: true },
  { key: "model", label: "3D Model", icon: <Box className="h-5 w-5" />, requiresAuth: true },
  { key: "texture", label: "Texture", icon: <Palette className="h-5 w-5" />, requiresAuth: true },
  { key: "rig", label: "Rig", icon: <Bone className="h-5 w-5" />, requiresAuth: true },
  { key: "animate", label: "Animate", icon: <Play className="h-5 w-5" />, requiresAuth: true },
  { key: "audio", label: "Audio", icon: <Music className="h-5 w-5" />, requiresAuth: true },
  { key: "export", label: "Export", icon: <Download className="h-5 w-5" />, requiresAuth: true },
  { key: "build", label: "Build", icon: <Wrench className="h-5 w-5" />, requiresAuth: true },
]

const steps2D: WorkflowStep[] = [
  { key: "chat", label: "Chat", icon: <MessageSquare className="h-5 w-5" />, requiresAuth: false },
  { key: "images", label: "Images", icon: <Image className="h-5 w-5" />, requiresAuth: true },
  { key: "sprites", label: "Sprites", icon: <Layers className="h-5 w-5" />, requiresAuth: true },
  { key: "animate", label: "Animate", icon: <Play className="h-5 w-5" />, requiresAuth: true },
  { key: "audio", label: "Audio", icon: <Music className="h-5 w-5" />, requiresAuth: true },
  { key: "export", label: "Export", icon: <Download className="h-5 w-5" />, requiresAuth: true },
  { key: "build", label: "Build", icon: <Wrench className="h-5 w-5" />, requiresAuth: true },
]

interface WorkflowStepIndicatorProps {
  currentStage: WorkflowStage
  completedStages: Set<WorkflowStage>
  isAuthenticated: boolean
  isGameDevActive?: boolean
  gameDevStep?: number
  gameType?: "2d" | "3d" | null
  isGeneratingImages?: boolean  // NEW: True when images are being generated
  hasGeneratedImages?: boolean  // NEW: True when images have been successfully generated and displayed
  imageCount?: number | null  // NEW: Number of images being generated (1-4 for 3D)
}

function getStepDescription(step: number, gameType: "2d" | "3d" | null, imageCount?: number | null): string {
  if (gameType === "2d") {
    // 2D Flow Descriptions
    if (step === 1) return "Game Concept"
    if (step === 2) return "Details"
    if (step === 3) return "Asset Selection"
    if (step === 4) return "Describe Asset"
    if (step === 5) return "Optimize Prompt"
    if (step === 6) return "Confirm Prompt"
    if (step === 7) return "Gen Samples"
    if (step === 8) return "Select Sample"
    if (step === 9) return "Anim Check"
    if (step === 10) return "Describe Anim"
    if (step === 11) return "Gen Sprites"
    if (step === 12) return "View Sprites"
    if (step === 13) return "Confirm Sprites"
    if (step === 14) return "Audio Intro"
    if (step === 15) return "Audio Type"
    if (step === 16) return "List Audio"
    if (step === 17) return "Gen Audio"
    if (step === 18) return "Confirm Audio"
    if (step === 19) return "Project Import"
    if (step === 20) return "Build Engine"
    return "Processing..."
  } else {
    // 3D Flow Descriptions (Default)
    if (step === 1) return "Game Concept"
    if (step === 2) return "Details"
    if (step === 3) return "Asset Selection"
    if (step === 4) return "Describe Asset"
    if (step === 5) return "Optimize Prompt"
    if (step === 6) return "Confirm Prompt"
    if (step === 7) return "Single/Multi Check"
    if (step === 8) return "View Selection"
    if (step === 9) return "View Check"
    if (step === 10) return "Gen Single Image"
    // Dynamic text based on imageCount
    if (step === 11) {
      if (imageCount === 1) return "Gen Single Image"
      if (imageCount === 2) return "Gen 2-View"
      if (imageCount === 3) return "Gen 3-View"
      return "Gen 4-View"  // default or when imageCount is 4 or null
    }
    if (step === 12) return "Confirm Images"
    if (step === 13) return "Generate Images"
    if (step === 14) return "Model Settings"
    if (step === 15) return "Trigger Model Gen"
    if (step === 16) return "Gen 3D Model"
    if (step === 17) return "Confirm Model"
    if (step === 18) return "Rigging Check"
    if (step === 19) return "Auto-Rigging"
    if (step === 20) return "Rigging Done"
    if (step === 21) return "Anim Check"
    if (step === 22) return "Select Anims"
    if (step === 23) return "Confirm Anims"
    if (step === 24) return "Gen Anims"
    if (step === 25) return "View Anims"
    if (step === 26) return "Confirm Anims"
    if (step === 27) return "Audio Intro"
    if (step === 28) return "Audio Type"
    if (step === 29) return "List Audio"
    if (step === 30) return "Gen Audio Prompts"
    if (step === 31) return "Review Prompts"
    if (step === 32) return "Gen Audio"
    if (step === 33) return "View Audio"
    if (step === 34) return "Confirm Audio"
    if (step === 35) return "Video Intro"
    if (step === 36) return "Video Unavailable"
    if (step === 37) return "Project Import"
    if (step === 38) return "Build Engine"
    return "Processing..."
  }
}

function getStageForGameDevStep(step: number, gameType: "2d" | "3d" | null): WorkflowStage {
  if (gameType === "2d") {
    if (step <= 3) return "chat"
    if (step <= 8) return "images"
    if (step <= 13) return "sprites"
    if (step <= 13) return "animate" // Sprites cover animation in 2D
    if (step <= 18) return "audio"
    if (step <= 19) return "export"
    return "build"
  } else {
    if (step <= 3) return "chat"
    if (step <= 13) return "images"
    if (step <= 17) return "model"
    if (step <= 20) return "rig"
    if (step <= 26) return "animate"
    if (step <= 34) return "audio"
    if (step <= 37) return "export"
    return "build"
  }
}

export function WorkflowStepIndicator({
  currentStage,
  completedStages,
  isAuthenticated,
  isGameDevActive,
  gameDevStep = 0,
  gameType = "3d", // Default to 3D if not specified
  isGeneratingImages = false,
  hasGeneratedImages = false,
  imageCount = null  // NEW: Image count for dynamic step description
}: WorkflowStepIndicatorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stepRefs = useRef<Map<WorkflowStage, React.RefObject<HTMLDivElement>>>(new Map())

  // Select steps based on game type
  const activeSteps = gameType === "2d" ? steps2D : steps3D

  // Initialize refs for each step
  activeSteps.forEach((step) => {
    if (!stepRefs.current.has(step.key)) {
      stepRefs.current.set(step.key, React.createRef<HTMLDivElement>())
    }
  })

  // Override currentStage if game dev flow is active
  // BUT: If generating images, stay on images stage regardless of step number
  const activeStage = isGameDevActive
    ? (isGeneratingImages && !hasGeneratedImages ? "images" : getStageForGameDevStep(gameDevStep, gameType))
    : currentStage

  return (
    <div className="bg-background border-l border-border h-full">
      {/* Terminal Title Bar */}
      <div className="border-b border-border px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-foreground font-bold font-mono">WORKFLOW {gameType?.toUpperCase()}</span>
        </div>
      </div>

      <div ref={containerRef} className="relative flex flex-col items-center gap-2 py-8 bg-background">
        {activeSteps.map((step, index) => {
          const stepRef = stepRefs.current.get(step.key)!
          const isActive = step.key === activeStage

          // For game dev flow, stages before the active one are completed
          // SPECIAL CASE: "images" stage is only completed when hasGeneratedImages is true
          let isCompleted: boolean
          if (isGameDevActive) {
            const activeIndex = activeSteps.findIndex(s => s.key === activeStage)
            if (step.key === "images") {
              // Images stage only completed when images are actually generated
              isCompleted = hasGeneratedImages && activeIndex > index
            } else {
              isCompleted = activeIndex > index
            }
          } else {
            isCompleted = completedStages.has(step.key)
          }

          const shouldShowBeam = (isCompleted || isActive) && index < activeSteps.length - 1
          const isLocked = step.requiresAuth && !isAuthenticated

          return (
            <React.Fragment key={step.key}>
              <div
                ref={stepRef}
                className="relative flex flex-col items-center"
              >
                {/* Step Circle */}
                <div
                  className={cn(
                    "relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-2 border-foreground transition-all font-mono",
                    isActive
                      ? "bg-foreground text-background scale-110 shadow-lg"
                      : isCompleted
                        ? "bg-foreground text-background"
                        : "bg-background text-foreground opacity-50",
                    isLocked && "opacity-60"
                  )}
                >
                  {isCompleted ? (
                    <Check className="h-6 w-6 text-background" />
                  ) : (
                    <div className={cn(
                      isActive ? "text-background" : "text-foreground"
                    )}>
                      {step.icon}
                    </div>
                  )}

                  {/* Lock Icon */}
                  {isLocked && (
                    <div className="absolute -top-1 -right-1 bg-foreground rounded-full p-0.5 border border-foreground">
                      <Lock className="h-3 w-3 text-background" />
                    </div>
                  )}
                </div>

                {/* Step Label */}
                <div
                  className={cn(
                    "mt-2 text-xs font-medium transition-all whitespace-nowrap font-mono",
                    isActive
                      ? "text-foreground"
                      : isCompleted
                        ? "text-foreground/70"
                        : "text-foreground/40"
                  )}
                >
                  {step.label}
                </div>
              </div>

              {/* Granular Step Indicator for Game Dev Flow */}
              {isGameDevActive && isActive && (
                <div className="my-2 px-2 py-1 bg-foreground text-background text-[10px] font-mono rounded text-center max-w-[100px] z-20">
                  <div className="font-bold">STEP {gameDevStep}</div>
                  <div className="leading-tight">{getStepDescription(gameDevStep, gameType, imageCount)}</div>
                </div>
              )}

              {/* Vertical Line between steps with animated beam */}
              {index < activeSteps.length - 1 && (
                <div className="relative h-12 w-0.5">
                  <div
                    className={cn(
                      "absolute inset-0 transition-all border-l border-foreground",
                      shouldShowBeam
                        ? "border-foreground"
                        : "border-foreground/30"
                    )}
                  />
                  {shouldShowBeam && (
                    <div
                      className="absolute inset-0 bg-gradient-to-b from-foreground/60 via-foreground/40 to-transparent animate-pulse"
                      style={{
                        animation: "shimmer 2s ease-in-out infinite",
                      }}
                    />
                  )}
                </div>
              )}
            </React.Fragment>
          )
        })}
      </div>
    </div>
  )
}
