import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import appIconLight from "../../assets/icon.jpg"
import appIconDark from "../../assets/icon.png"
import { useAuth } from "../../hooks/useAuth"
import { saveImageToStorage } from "../../lib/imageStorage"
import { uuidv4 } from "../../lib/uuid"
import { createAssetFromUrl } from "../../services/assetService"
import { generateFourViews } from "../../services/clipdrop"
import { generateImagePrompt } from "../../services/gemini"
import { checkJobStatus, generate3DModel } from "../../services/hitem3d"
import { generate3DViews, generateSampleImages, generateSprites, type ImageModel } from "../../services/imageGenerationHelpers"
import { saveModel, saveVideo } from "../../services/multiDbDataService"
import { saveSingleProjectFile } from "../../services/projectFiles"
import { createVideoPrediction, pollVideoPrediction } from "../../services/videoGeneration"
import type { Image, ImageView, Message, ModelStatus } from "../../store/useAppStore"
import { useAppStore } from "../../store/useAppStore"
import { useGameDevStore } from "../../store/useGameDevStore"
import { AudioGeneration } from "../audio-generation/AudioGeneration"
import { ChatInterface } from "../chat/ChatInterface"
import { ImageGeneration } from "../image-generation/ImageGeneration"
import { ImageViewer } from "../image-viewer/ImageViewer"
import { Model3DGeneration } from "../model-generation/Model3DGeneration"
import { ModelViewer } from "../model-viewer/ModelViewer"
import { LeftSidebar } from "../sidebar/LeftSidebar"
import { SpritesPlayer } from "../sprites/SpritesPlayer"
import { useTheme } from "../theme-provider"
import { Button } from "../ui/button"
import { SignUpPopup } from "../ui/SignUpPopup"
import { ThemeToggle } from "../ui/theme-toggle"
import { useToast } from "../ui/toast"
import { VideoGenerationLoader } from "../ui/VideoGenerationLoader"
import { VideoGeneration } from "../video-generation/VideoGeneration"
import { WorkflowStepIndicator, type WorkflowStage as IndicatorStage } from "./WorkflowStepIndicator"

type WorkflowStage = "chat" | "images" | "model" | "texture" | "rig" | "animate" | "audio" | "export" | "build" | "imageGeneration" | "videoGeneration" | "audioGeneration" | "model3DGeneration" | "sprites"
type GameType = "3d" | "2d" | null
type AssetType = "static" | "animated" | null

export function WorkflowManager() {
  const navigate = useNavigate()
  const { isAuthenticated, user } = useAuth()
  const { theme } = useTheme()
  // const { subscription, loading: pricingLoading } = usePricing() // unused
  const {
    currentAsset,
    images,
    currentModel,
    messages,
    setImages,
    setCurrentModel,
    addJob,
    updateJob,
    setIsGenerating,
    setMessages,
    setCurrentUserId,
    currentProject,
    // generatedFiles, // unused
    addGeneratedFile,
    githubConnection,
  } = useAppStore()
  // const isGenerating = useAppStore((state) => state.isGenerating) // unused
  const { addToast } = useToast()

  const {
    isActive: isGameDevActive,
    currentStep: gameDevStep,
    gameType: gameDevType
  } = useGameDevStore()

  const [stage, setStage] = useState<WorkflowStage>("chat")

  // Listen for model fallback errors
  useEffect(() => {
    const handleFallbackError = (event: CustomEvent) => {
      const { model, error } = event.detail
      addToast({
        title: "Model Fallback",
        description: `Model ${model} failed, falling back to koye-2dv1. Error: ${error}`,
        variant: "warning",
      })
    }

    window.addEventListener('model-fallback-error', handleFallbackError as EventListener)
    return () => window.removeEventListener('model-fallback-error', handleFallbackError as EventListener)
  }, [addToast])

  const [completedStages, setCompletedStages] = useState<Set<WorkflowStage>>(new Set())
  const [approvedViews, setApprovedViews] = useState<Set<ImageView>>(new Set())
  const [imagePrompt, setImagePrompt] = useState<string>("")
  const [showPromptEditor, setShowPromptEditor] = useState(false)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [showSignUpPopup, setShowSignUpPopup] = useState(false)
  const [isGeneratingImages, setIsGeneratingImages] = useState(false) // Separate flag for image generation
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false) // Separate flag for video generation

  // New flow state
  const [gameType, setGameType] = useState<GameType>(null)
  const [assetType, setAssetType] = useState<AssetType>(null)
  const [imageCount, setImageCount] = useState<number | null>(null) // For 3D: 1-4, null means not yet determined
  const [selectedModel] = useState<ImageModel | null>(null)
  const [selectedSampleImage, setSelectedSampleImage] = useState<number | null>(null)
  const [spriteCount, setSpriteCount] = useState<number | null>(null)
  const [animationDescription, setAnimationDescription] = useState<string>("")
  const [generatedSprites, setGeneratedSprites] = useState<Array<{ id: number; url: string; prompt: string }>>([])

  // Reset store when user changes (login/logout)
  useEffect(() => {
    setCurrentUserId(user?.id || null)
  }, [user?.id, setCurrentUserId])

  // Determine which model to use based on user plan
  // UPDATE: Now using ClipDrop (koye-2dv1) for ALL users with optimized prompt structure
  const determineModel = useCallback(async (): Promise<ImageModel> => {
    try {
      // If a specific model was already selected by user, use that
      if (selectedModel) {
        return selectedModel
      }

      // Default to koye-2dv1 (ClipDrop) for all users
      // Using optimized prompt structure for full-body, A-pose, game-ready characters
      return "koye-2dv1"
    } catch (error) {
      console.error("Error determining model, defaulting to koye-2dv1:", error)
      return "koye-2dv1"
    }
  }, [selectedModel])

  // Extract image count from user message (for 3D games)
  const extractImageCount = useCallback((content: string): number | null => {
    const lowerContent = content.toLowerCase()
    // Check for single image indicators
    if (
      lowerContent.includes("single image") ||
      lowerContent.includes("single front") ||
      lowerContent.includes("one image") ||
      lowerContent.includes("1 image") ||
      lowerContent.includes("front facing") ||
      lowerContent.includes("front-facing") ||
      lowerContent.includes("just front") ||
      lowerContent.includes("only front")
    ) {
      return 1
    }
    // Check for four images indicators
    if (
      lowerContent.includes("four images") ||
      lowerContent.includes("4 images") ||
      lowerContent.includes("all angles") ||
      lowerContent.includes("four views") ||
      lowerContent.includes("4 views") ||
      lowerContent.includes("all four") ||
      (lowerContent.includes("front") && lowerContent.includes("left") && lowerContent.includes("right") && lowerContent.includes("back"))
    ) {
      return 4
    }

    const match = content.match(/\b([1-4])\s*(image|view)/i)
    if (match) {
      const num = parseInt(match[1], 10)
      if (num >= 1 && num <= 4) {
        return num
      }
    }
    return null
  }, [])



  const persistGeneratedImages = useCallback(async (imagesToPersist: Image[]) => {
    const validImages = imagesToPersist.filter((img) => img.url && img.url !== "error")
    if (validImages.length === 0) {
      return
    }

    if (isAuthenticated && user) {
      try {
        // Try to save images using assetService first, with fallback to legacy saveImage
        const savedAssets = await Promise.all(
          validImages.map(async (img) => {
            try {
              // First, try the new assetService (handles storage bucket + metadata)
              const assetMetadata = await createAssetFromUrl(
                user.id,
                currentProject?.id || null,
                "image",
                `${img.view}_${img.id}.png`,
                img.url
              )

              return {
                original: img,
                saved: assetMetadata,
                usedLegacy: false
              }
            } catch (assetError) {
              console.warn(`AssetService failed for image ${img.id}, trying legacy saveImage:`, assetError)

              // Fallback: Use legacy saveImage from multiDbDataService
              // This saves to the 'images' table which should have proper RLS policies
              try {
                const { saveImage: legacySaveImage } = await import("../../services/multiDbDataService")
                const savedImage = await legacySaveImage(
                  user.id,
                  {
                    assetId: img.assetId || null,
                    view: img.view,
                    url: img.url, // Keep the blob/remote URL as-is
                    prompt: img.prompt || ""
                  },
                  currentProject?.id
                )

                return {
                  original: img,
                  saved: {
                    id: savedImage.id,
                    url: img.url, // Keep original URL since we didn't upload to storage
                    name: `${img.view}_${img.id}.png`
                  },
                  usedLegacy: true
                }
              } catch (legacyError) {
                console.error(`All save methods failed for image ${img.id}:`, legacyError)
                return null
              }
            }
          })
        )

        const successfulAssets = savedAssets.filter(a => a !== null) as { original: Image, saved: any, usedLegacy: boolean }[]

        if (successfulAssets.length === 0) {
          console.warn("No images were saved successfully")
          // Fall through to localStorage save
          throw new Error("All image save attempts failed")
        }

        // Update messages with the new permanent URLs
        const currentMessages = useAppStore.getState().messages
        const updatedMessages = currentMessages.map((msg) => {
          if (msg.generatedImages) {
            const updatedImages = msg.generatedImages.map((img) => {
              const saved = successfulAssets.find(
                (a) => a.original.view === img.view && a.original.prompt === msg.content
              )
              return saved ? { ...img, url: saved.saved.url } : img
            })
            return { ...msg, generatedImages: updatedImages }
          }
          return msg
        })
        setMessages(updatedMessages)

        // Update images in store with permanent URLs
        const updatedImagesForStore = successfulAssets.map(({ original, saved }) => ({
          ...original,
          id: saved.id,
          url: saved.url,
          assetId: saved.id
        }))
        setImages(updatedImagesForStore)

        const legacyCount = successfulAssets.filter(a => a.usedLegacy).length
        console.log(`Saved ${successfulAssets.length} images (${legacyCount} via legacy method)`)

        // Also save to project if connected - ADD IMAGES TO GENERATED FILES FOR BUILDER SIDEBAR
        if (currentProject && user) {
          try {
            await Promise.all(
              successfulAssets.map(async ({ original, saved }) => {
                const fileName = `assets/images/${saved.name}`

                // Try to fetch the image and convert to data URL for proper display in Builder
                try {
                  const response = await fetch(saved.url)
                  if (response.ok) {
                    const blob = await response.blob()
                    const reader = new FileReader()
                    const dataUrl = await new Promise<string>((resolve) => {
                      reader.onloadend = () => resolve(reader.result as string)
                      reader.readAsDataURL(blob)
                    })

                    // Add to generatedFiles store so it appears in BuilderSidebar
                    addGeneratedFile(fileName, dataUrl)
                  } else {
                    // If fetch fails, store the URL reference
                    addGeneratedFile(fileName, saved.url)
                  }
                } catch (fetchError) {
                  // If fetch fails, store the URL reference
                  console.warn("Could not fetch image, storing URL reference:", fetchError)
                  addGeneratedFile(fileName, saved.url)
                }

                // Also save to Supabase project files (as URL reference for persistence in file tree)
                const imageContent = `# Image Asset\n# ID: ${saved.id}\n# URL: ${saved.url}\n# View: ${original.view}\n`
                await saveSingleProjectFile(
                  currentProject.id,
                  user.id,
                  currentProject.name,
                  fileName,
                  imageContent,
                  githubConnection
                )
              })
            )
            console.log(`Saved ${successfulAssets.length} images to project files and BuilderSidebar: ${currentProject.name}`)
          } catch (projectError) {
            console.error("Error saving images to project:", projectError)
          }
        }

        return
      } catch (error) {
        console.error("Error saving images to database:", error)
        // Fall through to localStorage save
      }
    }

    // For non-authenticated users or if database save failed, save to localStorage (blob URLs will be lost on reload)
    validImages.forEach((img) => {
      try {
        saveImageToStorage({
          url: img.url,
          prompt: img.prompt,
          method: "workflow_auto",
          view: img.view,
        }, user?.id || null)
      } catch (storageError) {
        console.error("Failed to persist image to localStorage:", storageError)
      }
    })
  }, [isAuthenticated, user, currentAsset?.id, setMessages, currentProject, githubConnection, addGeneratedFile, setImages])

  // Handle 3D game image generation
  const handleGenerate3DImages = useCallback(async (
    prompt: string,
    count: number,
    model: ImageModel,
    assistantMessageId: string
  ) => {
    try {
      setIsGenerating(true)
      setIsGeneratingImages(true) // Set image generation flag

      // Create placeholder images
      const placeholderImages = Array.from({ length: count }, (_, i) => {
        const views = ["front", "back", "left", "right"]
        return {
          view: views[i] as ImageView,
          url: "",
        }
      })

      // Update message with placeholders
      const lastMessage = messages.find((msg) => msg.id === assistantMessageId)
      if (lastMessage) {
        const updatedMessage: Message = {
          ...lastMessage,
          generatedImages: placeholderImages,
        }
        const updatedMessages = messages.map((msg) =>
          msg.id === assistantMessageId ? updatedMessage : msg
        )
        setMessages(updatedMessages)
      }

      // Generate images
      const imageUrls = await generate3DViews(prompt, count, model)

      // Create image objects with IDs
      const newImages: Image[] = Object.entries(imageUrls).map(([view, url]) => ({
        id: uuidv4(),
        assetId: currentAsset?.id || "",
        view: view as ImageView,
        url,
        prompt,
        createdAt: new Date().toISOString(),
      }))

      // Upload images to storage if authenticated, then update URLs
      // Note: We now rely on persistGeneratedImages to handle storage and updating URLs
      let finalImageUrls = imageUrls
      // Old upload logic removed to avoid double-upload and errors

      // Update message with final images (using storage URLs if uploaded)
      const finalImages = Object.entries(finalImageUrls).map(([view, url]) => ({
        view: view as ImageView,
        url,
      }))

      // Get fresh messages from state to avoid stale closure issue
      const currentMessages = useAppStore.getState().messages
      const finalMessage = currentMessages.find((msg) => msg.id === assistantMessageId)
      if (finalMessage) {
        const updatedMessage: Message = {
          ...finalMessage,
          generatedImages: finalImages,
        }
        const updatedMessages = currentMessages.map((msg) =>
          msg.id === assistantMessageId ? updatedMessage : msg
        )
        setMessages(updatedMessages)
      }

      // Save to images store (with storage URLs if uploaded)
      setImages(newImages)
      await persistGeneratedImages(newImages)

      setCompletedStages((prev) => new Set([...prev, "chat"]))
    } catch (error) {
      console.error("Error generating 3D images:", error)
    } finally {
      setIsGenerating(false)
      setIsGeneratingImages(false) // Clear image generation flag
    }
  }, [currentAsset?.id, setImages, setMessages, persistGeneratedImages])

  // Handle 2D sample image generation
  const handleGenerate2DSamples = useCallback(async (
    prompt: string,
    model: ImageModel,
    assistantMessageId: string
  ) => {
    try {
      setIsGenerating(true)
      setIsGeneratingImages(true) // Set image generation flag

      // Generate 2-5 sample images (random between 2-5)
      const sampleCount = Math.floor(Math.random() * 4) + 2 // 2-5
      const samples = await generateSampleImages(prompt, sampleCount, model)

      // Get fresh messages from state to avoid stale closure issue
      const currentMessages = useAppStore.getState().messages
      const lastMessage = currentMessages.find((msg) => msg.id === assistantMessageId)
      if (lastMessage) {
        const updatedMessage: Message = {
          ...lastMessage,
          sampleImages: samples,
        }
        const updatedMessages = currentMessages.map((msg) =>
          msg.id === assistantMessageId ? updatedMessage : msg
        )
        setMessages(updatedMessages)
      }
    } catch (error) {
      console.error("Error generating 2D samples:", error)
    } finally {
      setIsGenerating(false)
      setIsGeneratingImages(false) // Clear image generation flag
    }
  }, [setMessages])

  // Handle sprite generation - defined early to avoid initialization issues
  const handleGenerateSprites = useCallback(async (
    count: number,
    animDesc: string
  ) => {
    try {
      setIsGenerating(true)
      setIsGeneratingImages(true) // Set image generation flag

      // Get the selected sample image prompt
      const currentMessages = messages
      const lastMessageWithSamples = currentMessages
        .slice()
        .reverse()
        .find(msg => msg.sampleImages && msg.sampleImages.length > 0)

      if (!lastMessageWithSamples || !selectedSampleImage) {
        console.error("No sample image selected")
        return
      }

      const selectedSample = lastMessageWithSamples.sampleImages![selectedSampleImage - 1]
      const basePrompt = selectedSample.prompt

      // Determine model
      const model = await determineModel()

      // Generate sprites
      const sprites = await generateSprites(basePrompt, animDesc, count, model)

      // Save sprites to state
      setGeneratedSprites(sprites)

      // Navigate to sprites page
      setStage("sprites")

    } catch (error) {
      console.error("Error generating sprites:", error)
    } finally {
      setIsGenerating(false)
      setIsGeneratingImages(false) // Clear image generation flag
    }
  }, [messages, selectedSampleImage, determineModel])

  // Handle video generation (cutscenes)
  const handleGenerateVideo = useCallback(async (
    imageUrls: string[],
    prompt: string,
    assistantMessageId: string
  ) => {
    try {
      setIsGenerating(true)
      setIsGeneratingVideo(true)

      // Create video prediction
      const predictionId = await createVideoPrediction({
        images: imageUrls,
        prompt: prompt || "",
        loop: false,
        maxWidth: 512,
        maxHeight: 512,
        interpolate: false,
        colorCorrection: true,
      })

      // Poll for completion
      const prediction = await pollVideoPrediction(
        predictionId,
        (status) => {
          console.log("Video generation status:", status)
        },
        60, // max attempts
        3000 // 3 second intervals
      )

      if (prediction.output && prediction.output.length > 0) {
        const videoUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output

        // Save video to database if user is authenticated
        if (isAuthenticated && user) {
          try {
            await saveVideo(user.id, {
              userId: user.id,
              url: videoUrl,
              prompt: prompt || "",
            }, currentProject?.id)
            console.log("Video saved to database")

            // Also save to project if connected
            if (currentProject) {
              try {
                const fileName = `assets/videos/video_${Date.now()}.mp4`
                const videoContent = `# Video\n# URL: ${videoUrl}\n# Prompt: ${prompt || ''}\n`
                await saveSingleProjectFile(
                  currentProject.id,
                  user.id,
                  currentProject.name,
                  fileName,
                  videoContent,
                  githubConnection
                )
                console.log(`Saved video to project: ${currentProject.name}`)
              } catch (projectError) {
                console.error("Error saving video to project:", projectError)
              }
            }
          } catch (error) {
            console.error("Error saving video to database:", error)
          }
        }

        // Update message with video - use fresh state
        const currentMessages = useAppStore.getState().messages
        const lastMessage = currentMessages.find((msg) => msg.id === assistantMessageId)
        if (lastMessage) {
          const updatedMessage: Message = {
            ...lastMessage,
            videos: [videoUrl],
          }
          const updatedMessages = currentMessages.map((msg) =>
            msg.id === assistantMessageId ? updatedMessage : msg
          )
          setMessages(updatedMessages)
        }
      } else {
        throw new Error("No video output in prediction result")
      }
    } catch (error) {
      console.error("Error generating video:", error)
      // Update message with error - use fresh state
      const currentMessages = useAppStore.getState().messages
      const lastMessage = currentMessages.find((msg) => msg.id === assistantMessageId)
      if (lastMessage) {
        const updatedMessage: Message = {
          ...lastMessage,
          content: lastMessage.content + "\n\nError generating cutscene: " + (error instanceof Error ? error.message : "Unknown error"),
        }
        const updatedMessages = currentMessages.map((msg) =>
          msg.id === assistantMessageId ? updatedMessage : msg
        )
        setMessages(updatedMessages)
      }
    } finally {
      setIsGenerating(false)
      setIsGeneratingVideo(false)
    }
  }, [setMessages, isAuthenticated, user])

  // Extract detailed prompt from AI's message (looks for quoted text which is the prompt)
  const extractPromptFromAIMessage = useCallback((aiMessage: string): string | null => {
    // Pattern 1: Look for text between quotes (the AI typically puts the prompt in quotes)
    const quotedMatch = aiMessage.match(/"([^"]{100,})"/s)
    if (quotedMatch && quotedMatch[1]) {
      return quotedMatch[1].trim()
    }

    // Pattern 2: Look for "Here's the prompt:" or similar headers followed by text
    const promptHeaderMatch = aiMessage.match(/(?:here'?s? (?:the|your|a) prompt|prompt:)\s*[:\n]?\s*(.{100,}?)(?:\n\n|please confirm|do you|ready to|shall i|would you)/is)
    if (promptHeaderMatch && promptHeaderMatch[1]) {
      return promptHeaderMatch[1].trim()
    }

    // Pattern 3: Look for the longest paragraph that's likely a prompt (over 200 chars, contains descriptive words)
    const paragraphs = aiMessage.split(/\n\n+/)
    const descriptiveParagraphs = paragraphs.filter(p =>
      p.length > 200 &&
      (p.includes('character') || p.includes('appearance') || p.includes('design') ||
        p.includes('style') || p.includes('detailed') || p.includes('wearing'))
    )
    if (descriptiveParagraphs.length > 0) {
      // Return the longest descriptive paragraph
      return descriptiveParagraphs.sort((a, b) => b.length - a.length)[0].trim()
    }

    return null
  }, [])

  // Auto-generate images and add to chat message (legacy - kept for backward compatibility)
  const handleGenerateImagesAuto = useCallback(async (userDescription: string, assistantMessageId: string, overrideCount?: number) => {
    try {
      // Get all messages to search for the detailed prompt
      const currentMessages = useAppStore.getState().messages

      let enhancedPrompt: string | null = null

      // Search through recent assistant messages (last 10) for the detailed prompt
      // The prompt is usually in a PREVIOUS message, not the "generating..." message
      const recentAssistantMessages = currentMessages
        .filter(m => m.role === "assistant")
        .slice(-10)
        .reverse() // Start from most recent

      console.log("=== IMAGE GENERATION DEBUG ===")
      console.log("Searching through", recentAssistantMessages.length, "recent AI messages for prompt...")

      for (const msg of recentAssistantMessages) {
        const extractedPrompt = extractPromptFromAIMessage(msg.content)
        if (extractedPrompt && extractedPrompt.length > 100) {
          console.log("✅ EXTRACTED PROMPT from AI message:")
          console.log("   First 200 chars:", extractedPrompt.substring(0, 200) + "...")
          console.log("   Prompt length:", extractedPrompt.length)
          enhancedPrompt = extractedPrompt
          break
        } else {
          console.log("❌ No valid prompt in message (length:", msg.content.length, ")")
        }
      }

      // If no prompt found in AI messages, fallback to generating new one
      if (!enhancedPrompt) {
        console.log("⚠️ Could not extract prompt from AI messages, generating new one...")
        console.log("   User description:", userDescription.substring(0, 100) + "...")
        enhancedPrompt = await generateImagePrompt(userDescription)
        console.log("🔄 GENERATED NEW PROMPT:")
        console.log("   First 200 chars:", enhancedPrompt.substring(0, 200) + "...")
      }

      setImagePrompt(enhancedPrompt)

      // Determine model
      const model = await determineModel()
      console.log("📷 Model selected:", model)
      console.log("   (koye-2dv1=ClipDrop, koye-2dv1.5=Pixazo, koye-2dv2=Banana, koye-2dv2.5=LightX)")

      // Use gameDevType from store if available, otherwise use local gameType state
      const effectiveGameType = gameDevType || gameType
      console.log("🎮 Game type:", effectiveGameType)

      // Check if it's 3D or 2D based on gameType state or detect from context
      if (effectiveGameType === "3d" || (!effectiveGameType && userDescription.toLowerCase().includes("3d"))) {
        setGameType("3d")
        // Use overrideCount if provided, else imageCount if set, else default 4
        const count = overrideCount !== undefined ? overrideCount : (imageCount !== null ? imageCount : 4)
        console.log("🔷 Generating", count, "3D view(s) with model:", model)
        console.log("   Full prompt being sent:", enhancedPrompt)
        console.log("=== END DEBUG ===")
        await handleGenerate3DImages(enhancedPrompt, count, model, assistantMessageId)
      } else if (effectiveGameType === "2d" || (!effectiveGameType && userDescription.toLowerCase().includes("2d"))) {
        setGameType("2d")
        console.log("🔷 Generating 2D samples with model:", model)
        console.log("   Full prompt being sent:", enhancedPrompt)
        console.log("=== END DEBUG ===")
        await handleGenerate2DSamples(enhancedPrompt, model, assistantMessageId)
      } else {
        // Default to 3D flow with 4 images (legacy)
        console.log("🔷 Generating 4 3D views (default) with model:", model)
        console.log("   Full prompt being sent:", enhancedPrompt)
        console.log("=== END DEBUG ===")
        await handleGenerate3DImages(enhancedPrompt, 4, model, assistantMessageId)
      }
    } catch (error) {
      console.error("Error generating images:", error)
    }
  }, [gameType, gameDevType, imageCount, determineModel, handleGenerate3DImages, handleGenerate2DSamples, extractPromptFromAIMessage])

  // Auto-progress: Listen for messages that indicate we should generate images
  // Made stricter: requires explicit confirmation and sufficient information
  useEffect(() => {
    const lastMessage = messages[messages.length - 1]
    const secondLastMessage = messages[messages.length - 2]

    if (
      lastMessage &&
      lastMessage.role === "assistant" &&
      stage === "chat" &&
      !lastMessage.generatedImages &&
      !lastMessage.sampleImages && // Only trigger if images haven't been generated yet
      !lastMessage.autoImageTriggerHandled
    ) {
      const content = lastMessage.content.toLowerCase()

      // Detect game type from conversation
      if (!gameType) {
        if (content.includes("3d") || content.includes("three dimensional") || content.includes("3-d")) {
          setGameType("3d")
        } else if (content.includes("2d") || content.includes("two dimensional") || content.includes("2-d") || content.includes("sprite") || content.includes("pixel")) {
          setGameType("2d")
        }
      }

      // Detect asset type for 2D games
      if (gameType === "2d" && !assetType) {
        if (content.includes("static") || content.includes("icon") || content.includes("ui") || content.includes("item")) {
          setAssetType("static")
        } else if (content.includes("animated") || content.includes("animation") || content.includes("character") || content.includes("sprite")) {
          setAssetType("animated")
        }
      }

      // For 3D games: Extract image count from user's previous message
      if (gameType === "3d" && secondLastMessage && secondLastMessage.role === "user") {
        const count = extractImageCount(secondLastMessage.content)
        if (count) {
          setImageCount(count)
        }
      }

      // STRICTER: Only very explicit phrases that indicate image generation is actually starting
      // Separated triggers for single image vs multiple images
      const singleImageTriggers = [
        "generating your image now",
        "generating single image now",
        "creating your image now",
        "generating the front image now",
        "generating front view now"
      ]

      const multipleImageTriggers = [
        "generating the images now",
        "generating images now",
        "starting image generation",
        "initiating image generation",
        "proceeding with image generation",
        "generating your images",
        "creating the images",
        "generating sample images now",
        "generating image variations now",
        "creating sample images now"
      ]

      // Check for single image trigger first
      const hasSingleImageTrigger = singleImageTriggers.some(trigger => content.includes(trigger))
      const hasMultipleImageTrigger = multipleImageTriggers.some(trigger => content.includes(trigger))

      let countToUse: number | undefined = undefined

      // Set image count based on the trigger phrase in AI's response
      if (hasSingleImageTrigger && !hasMultipleImageTrigger) {
        setImageCount(1)
        countToUse = 1
      } else if (hasMultipleImageTrigger) {
        // Check if AI message contains view list to determine 4 images
        if (content.includes("front") && content.includes("left") && content.includes("right") && content.includes("back")) {
          setImageCount(4)
          countToUse = 4
        } else if (content.includes("four") || content.includes("4 images") || content.includes("4 views")) {
          setImageCount(4)
          countToUse = 4
        } else {
          // Also check user's message for image count
          const userCount = secondLastMessage?.role === "user"
            ? extractImageCount(secondLastMessage.content)
            : null
          if (userCount !== null) {
            setImageCount(userCount)
            countToUse = userCount
          }
          // If still not set, leave it as null and let handleGenerateImagesAuto use default of 4
        }
      }

      if (!hasSingleImageTrigger && !hasMultipleImageTrigger) {
        return // Exit early if no explicit trigger
      }

      // STRICTER: Check for sufficient information before generating
      const userMessages = messages
        .filter((m) => m.role === "user")
        .slice(-5) // Check last 5 messages for more context
        .map((m) => m.content)
        .join(" ")

      if (!userMessages || userMessages.trim().length < 5) {
        // Require at least 5 characters of user input
        console.log("Image generation skipped: insufficient user input")
        return
      }

      // IMPORTANT: Include the AI's detailed prompt/description from the current message
      // This ensures that when the AI refines the prompt, we use that refined version
      const fullContext = userMessages + " " + lastMessage.content

      // STRICTER: Check for character/game details
      const userContentLower = userMessages.toLowerCase()
      const hasCharacterDetails =
        userContentLower.includes("character") ||
        userContentLower.includes("protagonist") ||
        userContentLower.includes("hero") ||
        userContentLower.includes("enemy") ||
        userContentLower.includes("npc") ||
        userContentLower.includes("creature") ||
        userContentLower.includes("monster") ||
        userContentLower.includes("asset") ||
        userContentLower.includes("sprite") ||
        userContentLower.includes("model")

      // For 3D games, require more specific details
      if (gameType === "3d") {
        const hasVisualDetails =
          userContentLower.includes("appearance") ||
          userContentLower.includes("look") ||
          userContentLower.includes("design") ||
          userContentLower.includes("style") ||
          userContentLower.includes("color") ||
          userContentLower.includes("outfit") ||
          userContentLower.includes("weapon") ||
          userContentLower.includes("armor") ||
          userContentLower.includes("clothing") ||
          userContentLower.includes("hair") ||
          userContentLower.includes("face") ||
          userContentLower.includes("body") ||
          userContentLower.includes("size") ||
          userContentLower.includes("height")

        // Relaxed checks for 3D games - if explicit trigger is present, trust the user/AI intent
        if (!hasCharacterDetails && !hasVisualDetails) {
          // Just log but don't return - allow generation if explicit trigger exists
          console.log("Notice: generating 3D images with minimal details")
        }
      }

      // For 2D games, relax check if explicit trigger is present
      if (gameType === "2d" && !hasCharacterDetails) {
        console.log("Notice: generating 2D images with minimal details")
      }

      // Removed minimum message count check to allow faster testing
      // const userMessageCount = messages.filter((m) => m.role === "user").length
      // if (userMessageCount < 2) { ... }

      // All checks passed - proceed with image generation
      const updatedMessages = messages.map((msg) =>
        msg.id === lastMessage.id
          ? { ...msg, autoImageTriggerHandled: true }
          : msg
      )
      setMessages(updatedMessages)
      // Pass full context including AI's refined prompt instead of just user messages
      handleGenerateImagesAuto(fullContext, lastMessage.id, countToUse)
    }
  }, [messages, stage, gameType, assetType, extractImageCount, handleGenerateImagesAuto, setMessages])

  // Auto-progress: Listen for messages that indicate we should generate videos (cutscenes)
  useEffect(() => {
    const lastMessage = messages[messages.length - 1]

    if (
      lastMessage &&
      lastMessage.role === "assistant" &&
      stage === "chat" &&
      !lastMessage.videos &&
      !lastMessage.autoVideoTriggerHandled
    ) {
      const content = lastMessage.content.toLowerCase()

      // Detect phrases that indicate video/cutscene generation should start
      const videoGenerationTriggers = [
        "generating cutscene",
        "cutscene generation",
        "creating cutscene",
        "generating video",
        "video generation",
        "creating video",
        "proceed to generate cutscene",
        "ready to generate cutscene",
        "generating the cutscene",
        "cutscene generation initiated"
      ]

      const shouldGenerateVideo = videoGenerationTriggers.some(trigger => content.includes(trigger))

      if (shouldGenerateVideo) {
        // Collect images from recent messages (generated images or sample images)
        const imageUrls: string[] = []

        // Look for generated images in recent messages
        const recentMessages = messages.slice(-5).reverse()
        for (const msg of recentMessages) {
          if (msg.generatedImages && msg.generatedImages.length > 0) {
            // Use up to 3 images from generated images
            const images = msg.generatedImages.slice(0, 3).map(img => img.url).filter(url => url && url !== "")
            imageUrls.push(...images)
            if (imageUrls.length >= 3) break
          }
          if (msg.sampleImages && msg.sampleImages.length > 0) {
            // Use up to 3 images from sample images
            const images = msg.sampleImages.slice(0, 3).map(img => img.url).filter(url => url && url !== "")
            imageUrls.push(...images)
            if (imageUrls.length >= 3) break
          }
        }

        // If we have at least one image, generate video
        if (imageUrls.length > 0) {
          // Mark message as handled
          const updatedMessages = messages.map((msg) =>
            msg.id === lastMessage.id
              ? { ...msg, autoVideoTriggerHandled: true }
              : msg
          )
          setMessages(updatedMessages)

          // Get user's description for prompt
          const userMessages = messages
            .filter((m) => m.role === "user")
            .slice(-3)
            .map((m) => m.content)
            .join(" ")

          const videoPrompt = userMessages || "Game cutscene animation"

          // Use up to 3 images
          const imagesToUse = imageUrls.slice(0, 3)
          handleGenerateVideo(imagesToUse, videoPrompt, lastMessage.id)
        }
      }
    }
  }, [messages, stage, handleGenerateVideo, setMessages])

  // Handle user input for sample image selection and sprite count selection
  useEffect(() => {
    const lastMessage = messages[messages.length - 1]
    const secondLastMessage = messages[messages.length - 2]

    if (lastMessage && lastMessage.role === "user" && stage === "chat") {
      const content = lastMessage.content.trim()

      // Check if user is selecting a sample image (typing number 1-5)
      if (gameType === "2d" && secondLastMessage && secondLastMessage.sampleImages) {
        const num = parseInt(content, 10)
        if (!isNaN(num) && num >= 1 && num <= secondLastMessage.sampleImages.length) {
          setSelectedSampleImage(num)

          // If asset is static, we're done
          if (assetType === "static") {
            // Process complete for static assets
            return
          }

          // If animated, we need to wait for animation description
          if (assetType === "animated") {
            // The AI should ask for animation description next
            return
          }
        }
      }

      // Check if user is providing animation description
      if (gameType === "2d" && assetType === "animated" && selectedSampleImage && !animationDescription) {
        // Check if this looks like an animation description (not a number)
        const isNumber = !isNaN(parseInt(content, 10))
        if (!isNumber && content.length > 5) {
          setAnimationDescription(content)
          // The AI should show sprite count options next
        }
      }

      // Check if user is selecting sprite count (5, 11, 22, or 44)
      if (gameType === "2d" && assetType === "animated" && animationDescription && !spriteCount) {
        const num = parseInt(content, 10)
        if (num === 5 || num === 11 || num === 22 || num === 44) {
          setSpriteCount(num)
          // Trigger sprite generation
          handleGenerateSprites(num, animationDescription)
        }
      }
    }
  }, [messages, stage, gameType, assetType, selectedSampleImage, animationDescription, spriteCount, handleGenerateSprites])

  const handleGenerateModel = useCallback(async () => {
    if (approvedViews.size < 4) {
      return
    }

    setIsGenerating(true)
    const jobId = uuidv4()

    addJob({
      id: jobId,
      type: "model_generation",
      status: "pending",
    })

    try {
      const imageMap = {
        front: images.find((img) => img.view === "front")?.url || "",
        left: images.find((img) => img.view === "left")?.url || "",
        right: images.find((img) => img.view === "right")?.url || "",
        back: images.find((img) => img.view === "back")?.url || "",
      }

      const hitemJobId = await generate3DModel(imageMap)

      const pollStatus = async () => {
        try {
          const status = await checkJobStatus(hitemJobId)
          updateJob(jobId, {
            status: status.status === "completed" ? "completed" : "processing",
            progress: status.progress,
            result: status.result,
          })

          if (status.status === "completed" && status.result) {
            const modelId = uuidv4()
            const model = {
              id: modelId,
              assetId: currentAsset?.id || "",
              url: status.result.modelUrl,
              format: status.result.format === "stl" ? "glb" : status.result.format, // Map stl to glb for compatibility
              status: "raw" as ModelStatus,
              createdAt: new Date().toISOString(),
            }
            setCurrentModel(model)

            // Save model to database if authenticated
            if (isAuthenticated && user) {
              try {
                await saveModel(user.id, {
                  assetId: currentAsset?.id || undefined,
                  url: status.result.modelUrl,
                  format: model.format as any,
                  status: "raw",
                } as any)
                console.log("Model saved to database")

                // Also save to project if connected
                if (currentProject) {
                  try {
                    const fileName = `assets/models/model_${modelId}.${model.format}`
                    const modelContent = `# 3D Model\n# URL: ${status.result.modelUrl}\n# Format: ${model.format}\n`
                    await saveSingleProjectFile(
                      currentProject.id,
                      user.id,
                      currentProject.name,
                      fileName,
                      modelContent,
                      githubConnection
                    )
                    console.log(`Saved model to project: ${currentProject.name}`)
                  } catch (projectError) {
                    console.error("Error saving model to project:", projectError)
                  }
                }
              } catch (error) {
                console.error("Error saving model to database:", error)
              }
            }

            setCompletedStages((prev) => new Set([...prev, "images"]))
            setStage("model")
            setIsGenerating(false)
          } else if (status.status === "processing") {
            setTimeout(pollStatus, 2000)
          } else if (status.status === "failed") {
            updateJob(jobId, { status: "failed", error: status.error })
            setIsGenerating(false)
          }
        } catch (error) {
          console.error("Error polling job status:", error)
          updateJob(jobId, { status: "failed", error: String(error) })
          setIsGenerating(false)
        }
      }

      pollStatus()
    } catch (error) {
      console.error("Error generating model:", error)
      updateJob(jobId, { status: "failed", error: String(error) })
      setIsGenerating(false)
    }
  }, [approvedViews.size, images, addJob, updateJob, setIsGenerating, setCurrentModel, currentAsset?.id, setStage, setCompletedStages, isAuthenticated, user, currentProject, githubConnection])

  // Auto-progress: When all 4 images are approved, automatically generate model
  useEffect(() => {
    if (stage === "images" && approvedViews.size === 4 && images.length === 4) {
      // Small delay for UX
      const timer = setTimeout(() => {
        handleGenerateModel()
      }, 1000)
      return () => clearTimeout(timer)
    }
  }, [approvedViews, images, stage, handleGenerateModel])

  // Auto-progress: When model is ready, move to texture stage
  useEffect(() => {
    if (stage === "model" && currentModel && currentModel.status === "raw") {
      setCompletedStages((prev) => new Set([...prev, "model"]))
      // Auto-advance to texture (you can add texture generation logic here)
      setTimeout(() => {
        setStage("texture")
      }, 1500)
    }
  }, [currentModel, stage])

  const handleConfirmPrompt = async () => {
    setIsGenerating(true)
    setShowPromptEditor(false)
    try {
      // Switch to images stage immediately to show loading cards
      setStage("images")
      setCompletedStages((prev) => new Set([...prev, "chat"]))

      // Create placeholder images with loading state
      const placeholderImages: Image[] = ["front", "left", "right", "back"].map((view) => ({
        id: uuidv4(),
        assetId: currentAsset?.id || "",
        view: view as ImageView,
        url: "", // Empty URL indicates loading
        prompt: imagePrompt,
        createdAt: new Date().toISOString(),
      }))
      setImages(placeholderImages)

      // Generate images via ClipDrop API
      const imageUrls = await generateFourViews(imagePrompt)

      // Update images with actual URLs
      const newImages: Image[] = Object.entries(imageUrls).map(([view, url]) => {
        const existing = placeholderImages.find(img => img.view === view)
        return {
          id: existing?.id || uuidv4(),
          assetId: currentAsset?.id || "",
          view: view as ImageView,
          url,
          prompt: imagePrompt,
          createdAt: new Date().toISOString(),
        }
      })

      setImages(newImages)
      await persistGeneratedImages(newImages)
    } catch (error) {
      console.error("Error generating images:", error)
      // Show error state
      const errorImages: Image[] = ["front", "left", "right", "back"].map((view) => ({
        id: uuidv4(),
        assetId: currentAsset?.id || "",
        view: view as ImageView,
        url: "error",
        prompt: imagePrompt,
        createdAt: new Date().toISOString(),
      }))
      setImages(errorImages)
    } finally {
      setIsGenerating(false)
    }
  }

  const handleApproveImage = (view: ImageView) => {
    setApprovedViews((prev) => {
      const newSet = new Set([...prev, view])
      if (newSet.size === 4) {
        setCompletedStages((prev) => new Set([...prev, "images"]))
      }
      return newSet
    })
  }

  const handleExport = async (format: "glb" | "fbx" | "obj" | "stl") => {
    if (!currentModel) return

    try {
      const response = await fetch(currentModel.url)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `model.${format}`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      setCompletedStages((prev) => new Set([...prev, "export"]))
    } catch (error) {
      console.error("Error exporting model:", error)
    }
  }

  return (
    <div className="flex h-screen flex-col bg-background overflow-hidden text-foreground">
      {/* Terminal Header */}
      <header className="shrink-0 border-b border-border bg-background">
        <div className="mx-auto max-w-full px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-3 relative">
                {/* App Icon - changes based on theme */}
                <img
                  src={theme === "dark" ? appIconDark : appIconLight}
                  alt="KOYE AI"
                  className="h-12 w-12 object-contain"
                />
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-foreground font-mono">
                    KOYE<span className="font-extrabold">_</span>AI
                  </h1>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    AI game builder
                  </p>
                </div>
              </div>
            </div>

            {/* Right side buttons */}
            <div className="flex items-center gap-6">
              {stage !== "imageGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("imageGeneration")
                  }}
                >
                  $ image_generation
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage === "imageGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("chat")
                  }}
                >
                  $ back_to_chat
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage !== "videoGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("videoGeneration")
                  }}
                >
                  $ video_generation
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage === "videoGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("chat")
                  }}
                >
                  $ back_to_chat
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage !== "audioGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("audioGeneration")
                  }}
                >
                  $ audio_generation
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage === "audioGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("chat")
                  }}
                >
                  $ back_to_chat
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage !== "model3DGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("model3DGeneration")
                  }}
                >
                  $ 3d_model_gen
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              {stage === "model3DGeneration" && (
                <button
                  className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                  onClick={() => {
                    setStage("chat")
                  }}
                >
                  $ back_to_chat
                  <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
                </button>
              )}

              <button
                className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                onClick={() => {
                  navigate("/animations")
                }}
              >
                $ animations_library
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
              </button>

              <button
                className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative group font-mono"
                onClick={() => {
                  navigate("/pricing")
                }}
              >
                $ pricing
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-foreground transition-all group-hover:w-full" />
              </button>

              <div className="flex items-center gap-2">
                <ThemeToggle />

                {isAuthenticated ? (
                  <Button
                    className="bg-foreground text-background hover:bg-muted-foreground font-mono text-xs font-bold px-4 py-2 border-2 border-foreground shadow-[2px_2px_0px_0px_hsl(var(--background))] hover:shadow-[1px_1px_0px_0px_hsl(var(--background))] transition-all rounded-none"
                    onClick={() => {
                      navigate("/dashboard")
                    }}
                  >
                    $ dashboard
                  </Button>
                ) : (
                  <Button
                    className="bg-foreground text-background hover:bg-muted-foreground font-mono text-xs font-bold px-4 py-2 border-2 border-foreground shadow-[2px_2px_0px_0px_hsl(var(--background))] hover:shadow-[1px_1px_0px_0px_hsl(var(--background))] transition-all rounded-none"
                    onClick={() => {
                      navigate("/signup")
                    }}
                  >
                    $ sign_up
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area with Sidebars */}
      <div className="flex flex-1 min-h-0 overflow-hidden bg-background">
        {/* Left Sidebar - Chat History & User Account (shown for chat, hidden for image generation and 3D model generation) */}
        {stage === "chat" && (
          <div className="shrink-0 transition-all duration-300 relative">
            <LeftSidebar isOpen={isSidebarOpen} onToggle={() => setIsSidebarOpen(!isSidebarOpen)} />
          </div>
        )}

        {/* Main Content - Chat/Workflow */}
        <div className="flex-1 min-w-0 overflow-hidden">
          {stage === "chat" && <ChatInterface />}

          {stage === "imageGeneration" && (
            <ImageGeneration
              isSidebarOpen={isSidebarOpen}
              onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            />
          )}

          {stage === "videoGeneration" && <VideoGeneration />}
          {stage === "audioGeneration" && <AudioGeneration />}

          {stage === "model3DGeneration" && <Model3DGeneration />}

          {stage === "sprites" && (
            <SpritesPlayer
              sprites={generatedSprites}
              animationName={animationDescription || "Animation"}
              onBack={() => setStage("chat")}
            />
          )}

          {stage === "images" && (
            <div className="flex h-full flex-col overflow-hidden">
              {!isAuthenticated ? (
                <div className="flex h-full items-center justify-center">
                  <div className="text-center">
                    <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                    <Button
                      onClick={() => navigate("/signup")}
                      className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                    >
                      $ sign_up
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto">
                  <ImageViewer
                    images={images}
                    onApprove={handleApproveImage}
                    approvedViews={approvedViews}
                  />
                </div>
              )}
            </div>
          )}

          {stage === "model" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : currentModel ? (
              <ModelViewer
                model={currentModel}
                onExport={handleExport}
                onClose={() => setStage("images")}
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">No 3D model available yet...</p>
                </div>
              </div>
            )
          )}

          {stage === "texture" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">Texture generation coming soon...</p>
                </div>
              </div>
            )
          )}

          {stage === "rig" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">Rigging coming soon...</p>
                </div>
              </div>
            )
          )}

          {stage === "animate" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">Animation coming soon...</p>
                </div>
              </div>
            )
          )}

          {stage === "export" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : currentModel ? (
              <ModelViewer
                model={currentModel}
                onExport={handleExport}
                onClose={() => setStage("model")}
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">No 3D model available yet...</p>
                </div>
              </div>
            )
          )}

          {stage === "build" && (
            !isAuthenticated ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <p className="text-foreground font-mono text-lg mb-4">$ sign_up_for_free_to_use_this_feature</p>
                  <Button
                    onClick={() => navigate("/signup")}
                    className="bg-foreground text-background hover:bg-muted-foreground border border-foreground font-mono"
                  >
                    $ sign_up
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="text-center text-muted-foreground font-mono">
                  <p className="text-lg">Build coming soon...</p>
                </div>
              </div>
            )
          )}
        </div>

        {/* Right Sidebar - Step Indicator */}
        {stage !== "model3DGeneration" && (
          <div className="shrink-0 w-32 overflow-y-auto">
            <WorkflowStepIndicator
              currentStage={stage === "imageGeneration" ? "chat" : (stage as IndicatorStage)}
              completedStages={new Set(Array.from(completedStages).filter(s => s !== "imageGeneration" && s !== "model3DGeneration") as Array<IndicatorStage>)}
              isAuthenticated={isAuthenticated}
              isGameDevActive={isGameDevActive}
              gameDevStep={gameDevStep}
              gameType={gameDevType}
              isGeneratingImages={isGeneratingImages}
              hasGeneratedImages={images.length > 0 && images.every(img => img.url && img.url !== "" && img.url !== "error")}
              imageCount={imageCount}
            />
          </div>
        )}
      </div>

      {/* Image Generation Loader - Removed as per user request */}
      {/* <ImageGenerationLoader isVisible={isGeneratingImages && stage === "chat"} /> */}

      {/* Video Generation Loader */}
      <VideoGenerationLoader isVisible={isGeneratingVideo && stage === "chat"} />

      {/* Sign Up Popup */}
      <SignUpPopup
        isOpen={showSignUpPopup}
        onClose={() => setShowSignUpPopup(false)}
      />

      {showPromptEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-background border-2 border-foreground shadow-2xl">
            {/* Terminal Title Bar */}
            <div className="border-b border-border px-4 py-2 flex items-center gap-2">
              <div className="flex-1 text-center">
                <span className="text-foreground font-mono text-sm font-bold">PROMPT EDITOR</span>
              </div>
            </div>
            <div className="p-6 space-y-4 font-mono">
              <div>
                <label className="block text-sm mb-1 text-foreground font-mono">
                  $ image_prompt:
                </label>
                <textarea
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  className="w-full min-h-[200px] rounded-md border border-input bg-background p-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-1 focus:ring-ring font-mono text-sm"
                  placeholder="Enter your image generation prompt..."
                />
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleConfirmPrompt}
                  className="flex-1 bg-foreground text-background hover:bg-muted-foreground font-mono text-sm border border-foreground"
                >
                  $ confirm_and_generate
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowPromptEditor(false)
                    setIsGenerating(false)
                  }}
                  className="flex-1 border-border bg-background text-foreground hover:bg-muted font-mono text-sm"
                >
                  $ cancel
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
