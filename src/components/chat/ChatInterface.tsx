import { Folder, Link2, Plus, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useAuth } from "../../hooks/useAuth"
import { uuidv4 } from "../../lib/uuid"
import { generateChatTitle } from "../../services/chatTitleGenerator"
import { getGameDevSystemPrompt } from "../../services/gameDevPrompt"
import { sendMessageToGemini, sendMessageToGeminiStream, sendMessageToGeminiWithThinking } from "../../services/gemini"
import { getGitHubOAuthUrl } from "../../services/github"
import { loadProjectFilesFromStorage, saveSingleProjectFile } from "../../services/projectFiles"
import { createProject, getProjects } from "../../services/supabase"
import type { Message } from "../../store/useAppStore"
import { useAppStore } from "../../store/useAppStore"
import { useGameDevStore } from "../../store/useGameDevStore"
import type { Project } from "../../types"
import { GameDevFlowUI } from "../game-flow/GameDevFlowUI"
import { Button } from "../ui/button"
import { ChatInput } from "./ChatInput"
import { MessageBubble } from "./MessageBubble"
import { ResponseMessage } from "./ResponseMessage"
import { VoiceChatLayout } from "./VoiceChatLayout"

export function ChatInterface() {
  const { user } = useAuth()
  const {
    messages,
    addMessage,
    setIsGenerating,
    isGenerating,
    currentSessionId,
    updateSessionTitle,
    currentProject,
    setCurrentProject,
    githubConnection,
    setGeneratedFiles,
    addGeneratedFile
  } = useAppStore()

  const {
    isActive: isGameDevActive,
    currentStep: gameDevStep,
    gameType,
    startFlow: startGameDevFlow,
    setStep: setGameDevStep,
    setGameType,
    saveProjectState,
    loadProjectState,
    clearActiveState
  } = useGameDevStore()

  // Get generatedFiles from store when needed for file references
  const getGeneratedFiles = () => useAppStore.getState().generatedFiles

  // Handle disconnecting project from this chat session
  const handleDisconnectProject = () => {
    if (currentProject && currentSessionId) {
      // Save game dev state for this project before disconnecting
      saveProjectState(currentProject.id)

      // Remove from localStorage
      localStorage.removeItem(`project_${currentSessionId}`)
      localStorage.removeItem(`chat_project_sync_${currentSessionId}`)

      // Clear from store
      setCurrentProject(null)

      // Clear active game dev state
      clearActiveState()
    }
  }

  const [showConnectDialog, setShowConnectDialog] = useState(false)
  const [showCreateProjectDialog, setShowCreateProjectDialog] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [newProjectDescription, setNewProjectDescription] = useState("")

  // Load projects when dialog opens
  useEffect(() => {
    if (showConnectDialog && user) {
      const loadProjects = async () => {
        setIsLoadingProjects(true)
        try {
          const userProjects = await getProjects(user.id)
          setProjects(userProjects)
        } catch (error) {
          console.error("Error loading projects:", error)
        } finally {
          setIsLoadingProjects(false)
        }
      }
      loadProjects()
    }
  }, [showConnectDialog, user])

  const handleConnectProject = (project: Project) => {
    // If there was a previous project, save its state first
    if (currentProject) {
      saveProjectState(currentProject.id)
    }

    setCurrentProject(project)
    setShowConnectDialog(false)

    // Load game dev state for the new project
    loadProjectState(project.id)

    // Persist project connection to localStorage
    if (currentSessionId) {
      localStorage.setItem(`project_${currentSessionId}`, JSON.stringify(project))
    }

    // Auto-open builder in new tab
    const builderUrl = `/builder/${project.id}?name=${encodeURIComponent(project.name)}&fromChat=true`
    window.open(builderUrl, `builder_${project.id}`)

    // Mark this session as connected to project for sync
    localStorage.setItem(`chat_project_sync_${currentSessionId}`, project.id)
  }


  // Check for pending project connection from Dashboard
  useEffect(() => {
    const pendingProject = localStorage.getItem('pending_project_connection')
    if (pendingProject && currentSessionId) {
      try {
        const project = JSON.parse(pendingProject) as Project

        // Disconnect any previous project
        if (currentProject) {
          saveProjectState(currentProject.id)
          localStorage.removeItem(`project_${currentSessionId}`)
          localStorage.removeItem(`chat_project_sync_${currentSessionId}`)
        }

        // Connect the new project
        setCurrentProject(project)
        loadProjectState(project.id)

        // Persist project connection
        localStorage.setItem(`project_${currentSessionId}`, JSON.stringify(project))
        localStorage.setItem(`chat_project_sync_${currentSessionId}`, project.id)

        // Clear the pending connection
        localStorage.removeItem('pending_project_connection')

        // Auto-open builder with the project
        const builderUrl = `/builder/${project.id}?name=${encodeURIComponent(project.name)}&fromChat=true`
        window.open(builderUrl, `builder_${project.id}`)
      } catch (error) {
        console.error("Error connecting pending project:", error)
        localStorage.removeItem('pending_project_connection')
      }
    }
  }, [currentSessionId, currentProject, setCurrentProject, saveProjectState, loadProjectState])


  // Load project connection on mount AND restore on focus (prevent auto-disconnect)
  useEffect(() => {
    const restoreProjectConnection = () => {
      if (currentSessionId) {
        const savedProject = localStorage.getItem(`project_${currentSessionId}`)
        if (savedProject) {
          try {
            const project = JSON.parse(savedProject)
            // Only restore if store doesn't have a project but localStorage does
            const currentStoreProject = useAppStore.getState().currentProject
            if (!currentStoreProject) {
              console.log("Restoring project connection from localStorage:", project.name)
              setCurrentProject(project)
            }
          } catch (error) {
            console.error("Error loading saved project:", error)
          }
        }
      }
    }

    // Restore on mount if no project is set
    if (!currentProject) {
      restoreProjectConnection()
    }

    // Also restore when window regains focus (handles tab switching, navigation, etc.)
    window.addEventListener("focus", restoreProjectConnection)

    // Also listen for visibility changes (handles browser minimizing/maximizing)
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        restoreProjectConnection()
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("focus", restoreProjectConnection)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [currentSessionId, currentProject, setCurrentProject])

  // Load project files when project is connected and FILE mode is active
  useEffect(() => {
    if (currentProject && user) {
      const loadFiles = async () => {
        try {
          const files = await loadProjectFilesFromStorage(
            currentProject.id,
            user.id,
            githubConnection
          )

          if (Object.keys(files).length > 0) {
            // Merge with existing files, prioritizing loaded project files
            const currentFiles = useAppStore.getState().generatedFiles
            setGeneratedFiles({ ...currentFiles, ...files })
          } else {
            // Fallback to localStorage
            const storageKey = `project_${currentProject.id}_files`
            const savedData = localStorage.getItem(storageKey)
            if (savedData) {
              try {
                const parsed = JSON.parse(savedData)
                if (parsed.files && Object.keys(parsed.files).length > 0) {
                  const currentFiles = useAppStore.getState().generatedFiles
                  setGeneratedFiles({ ...currentFiles, ...parsed.files })
                }
              } catch (error) {
                console.error('Error loading from localStorage:', error)
              }
            }
          }
        } catch (error) {
          console.error('Error loading project files:', error)
        }
      }

      loadFiles()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProject?.id, user?.id])


  const handleCreateProject = async () => {
    if (!user || !newProjectName.trim()) return

    // Check if GitHub is connected
    if (!githubConnection || !githubConnection.accessToken) {
      alert("Please connect your GitHub account first to create projects.")
      setShowCreateProjectDialog(false)
      // Optionally, trigger GitHub connection
      handleConnectGitHub()
      return
    }

    try {
      const newProject = await createProject({
        userId: user.id,
        name: newProjectName.trim(),
        description: newProjectDescription.trim() || "",
      })
      setProjects([newProject, ...projects])
      setCurrentProject(newProject)
      setNewProjectName("")
      setNewProjectDescription("")
      setShowCreateProjectDialog(false)

      // Persist project connection to localStorage
      if (currentSessionId) {
        localStorage.setItem(`project_${currentSessionId}`, JSON.stringify(newProject))
        localStorage.setItem(`chat_project_sync_${currentSessionId}`, newProject.id)
      }

      // Auto-open builder with the new project
      const builderUrl = `/builder/${newProject.id}?name=${encodeURIComponent(newProject.name)}&fromChat=true`
      window.open(builderUrl, `builder_${newProject.id}`)
    } catch (error) {
      console.error("Error creating project:", error)
      alert("Failed to create project. Please try again.")
    }
  }

  const handleConnectGitHub = () => {
    try {
      const oauthUrl = getGitHubOAuthUrl()
      window.location.href = oauthUrl
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Failed to connect to GitHub"
      alert(errorMessage)
      console.error("GitHub OAuth error:", error)
    }
  }



  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null)
  const [streamingContent, setStreamingContent] = useState<string>("")
  const [thinkingText, setThinkingText] = useState<string>("")
  const [isThinking, setIsThinking] = useState<boolean>(false)
  const [isImageGenerating, setIsImageGenerating] = useState<boolean>(false)
  const [isSwitchingModel, setIsSwitchingModel] = useState<boolean>(false)
  const [switchingMessage, setSwitchingMessage] = useState<string>("")
  const shouldStopRef = useRef<boolean>(false)
  const titleGeneratedRef = useRef<boolean>(false)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }

  // Detect image generation state
  useEffect(() => {
    const lastMessage = messages[messages.length - 1]
    if (lastMessage?.role === "assistant" && lastMessage.generatedImages) {
      const hasLoadingImages = lastMessage.generatedImages.some(img => !img.url || img.url === "")
      setIsImageGenerating(hasLoadingImages)
    } else {
      setIsImageGenerating(false)
    }
  }, [messages])

  // Detect game engine trigger phrases (2D and 3D)
  useEffect(() => {
    const lastMessage = messages[messages.length - 1]
    if (!lastMessage || lastMessage.role !== "assistant") return

    const content = lastMessage.content.toLowerCase()

    // Check for 2D game engine trigger phrases
    const engine2DTriggers = [
      "opening 2d game engine",
      "launching 2d game engine",
      "opening phaser game engine",
      "launching phaser engine",
      "opening the 2d game engine now",
      "launching the 2d game engine now",
      "let's test your game in the 2d engine",
      "opening game engine to test your assets"
    ]

    // Check for 3D game engine trigger phrases
    const engine3DTriggers = [
      "opening 3d game engine",
      "launching 3d game engine",
      "opening babylon game engine",
      "launching babylon engine",
      "opening the 3d game engine now",
      "launching the 3d game engine now",
      "let's test your game in the 3d engine",
      "opening game engine to view your 3d models",
      "let's preview your 3d models in the game engine"
    ]

    const shouldOpen2DEngine = engine2DTriggers.some(trigger => content.includes(trigger))
    const shouldOpen3DEngine = engine3DTriggers.some(trigger => content.includes(trigger))

    if (shouldOpen2DEngine) {
      // Open 2D game engine in new tab
      const engineUrl = `${window.location.origin}/phaser-2d-engine`
      window.open(engineUrl, '_blank', 'noopener,noreferrer')
    } else if (shouldOpen3DEngine) {
      // Open 3D game engine in new tab
      const engineUrl = `${window.location.origin}/game-engine`
      window.open(engineUrl, '_blank', 'noopener,noreferrer')
    }
  }, [messages])

  useEffect(() => {
    scrollToBottom()
  }, [messages, isGenerating, streamingContent, thinkingText, isThinking, isImageGenerating])

  const handleStop = () => {
    shouldStopRef.current = true
    setIsGenerating(false)
    setIsThinking(false)

    // Save current streaming content if any
    if (streamingContent && streamingMessageId) {
      const assistantMessage: Message = {
        id: streamingMessageId,
        role: "assistant",
        content: streamingContent,
        timestamp: new Date(),
      }
      addMessage(assistantMessage)
    }

    // Clean up
    setStreamingMessageId(null)
    setStreamingContent("")
    setThinkingText("")

    // Note: The streaming loop will check shouldStopRef and break naturally
  }

  const handleSend = async (content: string, images: File[], mentionedFiles: string[] = []) => {
    // Reset title generation flag for new conversations
    const state = useAppStore.getState()
    const currentSession = state.sessions.find(s => s.id === state.currentSessionId)
    if (currentSession && currentSession.messages.length === 0) {
      titleGeneratedRef.current = false
    }

    // Check for Game Dev Flow command
    if (content.trim().toLowerCase() === "/gamedev") {
      startGameDevFlow()
      const userMessage: Message = {
        id: uuidv4(),
        role: "user",
        content: "Start Game Dev Flow",
        timestamp: new Date(),
      }
      addMessage(userMessage)

      // Trigger AI to start the flow
      handleSend("Let's start the 3D game development flow. Please ask me about my game description.", [])
      return
    }

    // Add user message
    const userMessage: Message = {
      id: uuidv4(),
      role: "user",
      content,
      images: images.length > 0 ? images.map((img) => URL.createObjectURL(img)) : undefined,
      timestamp: new Date(),
    }
    addMessage(userMessage)

    setIsGenerating(true)
    setStreamingContent("")
    setThinkingText("")

    try {
      // Convert images to base64 for Gemini
      const imageParts = await Promise.all(
        images.map(async (file) => {
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader()
            reader.onloadend = () => {
              const base64String = reader.result as string
              resolve(base64String.split(",")[1])
            }
            reader.readAsDataURL(file)
          })
          return {
            inlineData: {
              mimeType: file.type,
              data: base64,
            },
          }
        })
      )

      // Handle file references when project is connected (@filename)
      let processedContent = content
      let projectContext = ""

      if (currentProject) {
        // Add project context to inform AI about file operation capabilities
        projectContext = `\n\n[PROJECT CONTEXT]
You have FULL PERMISSION to create, edit, and delete files in the connected project: "${currentProject.name}"

To perform file operations, use these EXACT markers:
- CREATE_FILE: [CREATE_FILE: path/to/file.ext, file content here]
- EDIT_FILE: [EDIT_FILE: path/to/file.ext, new file content here]
- DELETE_FILE: [DELETE_FILE: path/to/file.ext]

Examples:
[CREATE_FILE: src/main.js, console.log("Hello World");]
[EDIT_FILE: src/main.js, console.log("Updated!");]
[DELETE_FILE: old-file.js]

The system will automatically execute these operations and save them to the project.`

        const files = getGeneratedFiles()
        const fileContents: string[] = []

        // Process explicitly mentioned files
        if (mentionedFiles.length > 0) {
          for (const filePath of mentionedFiles) {
            const fileContent = files[filePath]
            if (fileContent) {
              fileContents.push(`File: ${filePath}\n\`\`\`\n${fileContent}\n\`\`\``)
            }
          }
        }

        // Also check for regex matches in the text (legacy/fallback)
        if (content.includes("@")) {
          const fileRefRegex = /@([^\s]+)/g
          const fileRefs = Array.from(content.matchAll(fileRefRegex))

          for (const match of fileRefs) {
            const filePath = match[1]
            // Avoid duplicates if already added via mentionedFiles
            if (!mentionedFiles.includes(filePath)) {
              const fileContent = files[filePath] || files[`assets/${filePath}`] || files[`src/${filePath}`]
              if (fileContent) {
                fileContents.push(`File: ${filePath}\n\`\`\`\n${fileContent}\n\`\`\``)
              }
            }
          }
        }

        // Append file contents to the message
        if (fileContents.length > 0) {
          processedContent = `${content}\n\nReferenced files:\n${fileContents.join("\n\n")}`
        }
      }

      // Append project context
      if (projectContext) {
        processedContent = processedContent + projectContext
      }

      // Inject Game Dev System Prompt if active or detecting type
      let systemPrompt = ""
      if (isGameDevActive || gameType === null) {
        systemPrompt = getGameDevSystemPrompt(gameDevStep, gameType, !!currentProject)
      }

      const geminiMessages: Array<{
        role: "user" | "model"
        parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>
      }> = [
          ...(systemPrompt ? [{
            role: "user" as const,
            parts: [{ text: "SYSTEM INSTRUCTION: " + systemPrompt }]
          }] : []),
          ...(Array.isArray(messages) ? messages : []).map((msg) => ({
            role: (msg.role === "user" ? "user" : "model") as "user" | "model",
            parts: [{ text: msg.content }],
          })),
          {
            role: "user" as const,
            parts: [
              ...(processedContent ? [{ text: processedContent }] : []),
              ...imageParts,
            ],
          },
        ]

      const assistantMessageId = uuidv4()
      setStreamingMessageId(assistantMessageId)
      shouldStopRef.current = false

      // Show thinking state initially
      setIsThinking(true)

      // Streaming mode: Streaming with typing animation (3 words at a time)
      let accumulatedText = ""
      let displayedWordCount = 0

      try {
        for await (const chunk of sendMessageToGeminiStream(geminiMessages)) {
          // Check if stop was requested
          if (shouldStopRef.current) {
            break
          }

          // Once we start receiving chunks, hide thinking and show streaming
          if (accumulatedText === "" && chunk) {
            setIsThinking(false)
            setThinkingText("")
            setIsSwitchingModel(false)
            setSwitchingMessage("")
          }

          accumulatedText += chunk

          // Split into words (preserving spaces)
          const allWords = accumulatedText.match(/\S+\s*/g) || []

          // Display 3 words at a time
          while (allWords.length > displayedWordCount && !shouldStopRef.current) {
            const wordsToDisplay = allWords.slice(0, Math.min(displayedWordCount + 3, allWords.length))
            const displayText = wordsToDisplay.join("")
            setStreamingContent(displayText)
            displayedWordCount = wordsToDisplay.length

            // Small delay for typing effect
            await new Promise(resolve => setTimeout(resolve, 100))
          }

          // Check again after processing chunk
          if (shouldStopRef.current) {
            break
          }
        }

        // Final update with complete text (only if not stopped)
        if (!shouldStopRef.current && accumulatedText) {
          setStreamingContent(accumulatedText)

          const assistantMessage: Message = {
            id: assistantMessageId,
            role: "assistant",
            content: accumulatedText,
            timestamp: new Date(),
          }
          addStreamingMessage(assistantMessage)

          // Parse and execute file operations if project is connected
          if (currentProject && user) {
            parseAndExecuteFileOperations(accumulatedText)
          }

          // Parse and execute game dev steps (always check for game type detection)
          parseAndExecuteGameDevSteps(accumulatedText)

          // Generate title after first AI response
          if (!titleGeneratedRef.current && currentSessionId) {
            titleGeneratedRef.current = true
            generateTitleForSession()
          }
        } else if (shouldStopRef.current && accumulatedText) {
          // Save partial content if stopped
          const assistantMessage: Message = {
            id: assistantMessageId,
            role: "assistant",
            content: accumulatedText,
            timestamp: new Date(),
          }
          addStreamingMessage(assistantMessage)

          // Parse and execute file operations if project is connected
          if (currentProject && user) {
            parseAndExecuteFileOperations(accumulatedText)
          }

          // Parse and execute game dev steps (always check for game type detection)
          parseAndExecuteGameDevSteps(accumulatedText)

          // Generate title after first AI response
          if (!titleGeneratedRef.current && currentSessionId) {
            titleGeneratedRef.current = true
            generateTitleForSession()
          }
        }
      } catch (streamError) {
        // Check error type and handle accordingly
        const errorMsg = streamError instanceof Error ? streamError.message : String(streamError)

        // Check if it's a quota error (429) - might be switching to base model
        const isQuotaError = errorMsg.includes("429") || errorMsg.includes("quota") || errorMsg.includes("Quota exceeded")
        const isImageModelQuota = isQuotaError && errorMsg.includes("image") || errorMsg.includes("gemini-2.5-flash-image")

        // If it's an image model quota error, the streaming function will automatically fallback to base model
        // We need to show a smooth transition
        if (isImageModelQuota) {
          // Show switching animation
          setIsSwitchingModel(true)
          setSwitchingMessage("Switching to base model...")
          setIsThinking(true)
          setThinkingText("Model limit reached. Switching to base model for better availability...")

          // Fade out streaming content
          setStreamingContent("")
          await new Promise(resolve => setTimeout(resolve, 800))

          // The streaming function will automatically retry with base model
          // We'll catch it in the next iteration, but for now show thinking
          setIsSwitchingModel(false)
          setSwitchingMessage("")
          setIsThinking(false)
          setThinkingText("")

          // Try to continue with base model streaming
          try {
            // Re-attempt streaming (the function will use base model now)
            let fallbackAccumulatedText = ""
            let fallbackDisplayedWordCount = 0

            for await (const chunk of sendMessageToGeminiStream(geminiMessages)) {
              if (shouldStopRef.current) break

              fallbackAccumulatedText += chunk
              const allWords = fallbackAccumulatedText.match(/\S+\s*/g) || []

              while (allWords.length > fallbackDisplayedWordCount && !shouldStopRef.current) {
                const wordsToDisplay = allWords.slice(0, Math.min(fallbackDisplayedWordCount + 3, allWords.length))
                const displayText = wordsToDisplay.join("")
                setStreamingContent(displayText)
                fallbackDisplayedWordCount = wordsToDisplay.length
                await new Promise(resolve => setTimeout(resolve, 100))
              }

              if (shouldStopRef.current) break
            }

            if (!shouldStopRef.current && fallbackAccumulatedText) {
              setStreamingContent(fallbackAccumulatedText)
              const assistantMessage: Message = {
                id: assistantMessageId,
                role: "assistant",
                content: fallbackAccumulatedText,
                timestamp: new Date(),
              }
              addStreamingMessage(assistantMessage)

              // Generate title after first AI response
              if (!titleGeneratedRef.current && currentSessionId) {
                titleGeneratedRef.current = true
                generateTitleForSession()
              }
            }
            return
          } catch (fallbackStreamError) {
            // If fallback streaming also fails, continue to error handling below
            console.error("Fallback streaming failed:", fallbackStreamError)
          }
        }

        // Check if it's a quota error - if so, show helpful message
        if (isQuotaError && !isImageModelQuota) {
          setIsThinking(false)
          setIsSwitchingModel(false)
          setSwitchingMessage("")
          const quotaErrorMessage: Message = {
            id: assistantMessageId,
            role: "assistant",
            content: "I'm currently experiencing high demand. Please check your API quota or try again in a moment. If you're using the free tier, you may have reached the daily limit.",
            timestamp: new Date(),
          }
          addMessage(quotaErrorMessage)
          return
        }

        // Check if it's a 503 error (model overloaded) - fall back to non-streaming mode
        if (errorMsg.includes("503") || errorMsg.includes("overloaded") || errorMsg.includes("UNAVAILABLE")) {
          // Show switching animation
          setIsSwitchingModel(true)
          setSwitchingMessage("Switching to standard mode...")
          setIsThinking(true)
          setThinkingText("Service overloaded. Switching to standard response mode...")

          // Fade out streaming content
          setStreamingContent("")
          await new Promise(resolve => setTimeout(resolve, 800))

          setIsSwitchingModel(false)
          setSwitchingMessage("")
          setIsThinking(false)
          setThinkingText("")

          try {
            // Fall back to non-streaming mode
            const response = await sendMessageToGemini(geminiMessages)

            const assistantMessage: Message = {
              id: assistantMessageId,
              role: "assistant",
              content: response,
              timestamp: new Date(),
            }
            addMessage(assistantMessage)

            // Generate title after first AI response
            if (!titleGeneratedRef.current && currentSessionId) {
              titleGeneratedRef.current = true
              generateTitleForSession()
            }
            return
          } catch (fallbackError) {
            // If fallback also fails, show error
            const fallbackErrorMsg = fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
            const errorMessage: Message = {
              id: assistantMessageId,
              role: "assistant",
              content: fallbackErrorMsg.includes("503") || fallbackErrorMsg.includes("overloaded")
                ? "The service is currently overloaded. Please try again in a few moments."
                : "Sorry, I encountered an error processing your request. Please try again.",
              timestamp: new Date(),
            }
            addMessage(errorMessage)
            return
          }
        }

        // For other errors, try thinking mode as fallback
        setIsSwitchingModel(true)
        setSwitchingMessage("Switching to thinking mode...")
        setIsThinking(true)
        setThinkingText("Analyzing your request...")

        // Fade out streaming content
        setStreamingContent("")
        await new Promise(resolve => setTimeout(resolve, 600))

        setIsSwitchingModel(false)
        setSwitchingMessage("")

        try {
          const { response, thinking } = await sendMessageToGeminiWithThinking(geminiMessages)

          setThinkingText(thinking || "Processing complete.")

          // Show thinking text briefly, then show response
          await new Promise(resolve => setTimeout(resolve, 1000))

          setIsThinking(false)
          setThinkingText("")

          const assistantMessage: Message = {
            id: assistantMessageId,
            role: "assistant",
            content: response,
            timestamp: new Date(),
          }
          addMessage(assistantMessage)

          // Generate title after first AI response
          if (!titleGeneratedRef.current && currentSessionId) {
            titleGeneratedRef.current = true
            generateTitleForSession()
          }
        } catch (thinkingError) {
          // If thinking mode also fails, show error
          setIsThinking(false)
          setIsSwitchingModel(false)
          setSwitchingMessage("")
          const thinkingErrorMessage = thinkingError instanceof Error ? thinkingError.message : String(thinkingError)
          const errorMessage: Message = {
            id: assistantMessageId,
            role: "assistant",
            content: thinkingErrorMessage.includes("quota") || thinkingErrorMessage.includes("429")
              ? "API quota exceeded. Please check your billing or try again later."
              : thinkingErrorMessage.includes("503") || thinkingErrorMessage.includes("overloaded")
                ? "The service is currently overloaded. Please try again in a few moments."
                : "Sorry, I encountered an error processing your request. Please try again.",
            timestamp: new Date(),
          }
          addMessage(errorMessage)
        }
      }
    } catch (error) {
      console.error("Error sending message:", error)
      const errorMessage: Message = {
        id: uuidv4(),
        role: "assistant",
        content: "Sorry, I encountered an error. Please try again.",
        timestamp: new Date(),
      }
      addMessage(errorMessage)
    } finally {
      setIsGenerating(false)
      setStreamingMessageId(null)
      setStreamingContent("")
      setThinkingText("")
      setIsThinking(false)
      setIsSwitchingModel(false)
      setSwitchingMessage("")
    }
  }

  // Parse and execute file operations from AI response
  const parseAndExecuteFileOperations = async (content: string) => {
    if (!currentProject || !user) return

    // Parse CREATE_FILE operations: [CREATE_FILE: path, content]
    const createFileRegex = /\[CREATE_FILE:\s*([^\]]+?),\s*([^\]]+?)\]/gs
    let match
    const createMatches: Array<{ path: string; content: string }> = []
    while ((match = createFileRegex.exec(content)) !== null) {
      createMatches.push({
        path: match[1].trim(),
        content: match[2].trim()
      })
    }

    // Parse EDIT_FILE operations: [EDIT_FILE: path, new content]
    const editFileRegex = /\[EDIT_FILE:\s*([^\]]+?),\s*([^\]]+?)\]/gs
    const editMatches: Array<{ path: string; content: string }> = []
    while ((match = editFileRegex.exec(content)) !== null) {
      editMatches.push({
        path: match[1].trim(),
        content: match[2].trim()
      })
    }

    // Parse DELETE_FILE operations: [DELETE_FILE: path]
    const deleteFileRegex = /\[DELETE_FILE:\s*([^\]]+?)\]/g
    const deleteMatches: string[] = []
    while ((match = deleteFileRegex.exec(content)) !== null) {
      deleteMatches.push(match[1].trim())
    }

    // Execute CREATE_FILE operations
    for (const { path, content: fileContent } of createMatches) {
      try {
        addGeneratedFile(path, fileContent)
        await saveSingleProjectFile(
          currentProject.id,
          user.id,
          currentProject.name,
          path,
          fileContent,
          githubConnection
        )
        console.log(`AI created file: ${path}`)
      } catch (error) {
        console.error(`Error creating file ${path}:`, error)
      }
    }

    // Execute EDIT_FILE operations
    for (const { path, content: fileContent } of editMatches) {
      try {
        addGeneratedFile(path, fileContent)
        await saveSingleProjectFile(
          currentProject.id,
          user.id,
          currentProject.name,
          path,
          fileContent,
          githubConnection
        )
        console.log(`AI edited file: ${path}`)
      } catch (error) {
        console.error(`Error editing file ${path}:`, error)
      }
    }

    // Execute DELETE_FILE operations
    for (const path of deleteMatches) {
      try {
        const currentFiles = getGeneratedFiles()
        const updatedFiles = { ...currentFiles }
        delete updatedFiles[path]
        setGeneratedFiles(updatedFiles)
        console.log(`AI deleted file: ${path}`)
      } catch (error) {
        console.error(`Error deleting file ${path}:`, error)
      }
    }
  }

  // Parse and execute game dev steps from AI response
  const parseAndExecuteGameDevSteps = (content: string) => {
    // Parse [RESET_FLOW]
    if (content.includes('[RESET_FLOW]')) {
      const { resetFlow } = useGameDevStore.getState()
      resetFlow()
      console.log('Game dev flow has been reset.')
      return
    }

    // Parse [GAME_TYPE: 2D] or [GAME_TYPE: 3D]
    const gameTypeRegex = /\[GAME_TYPE:\s*(2D|3D)\]/i
    const gameTypeMatch = content.match(gameTypeRegex)

    if (gameTypeMatch) {
      const detectedType = gameTypeMatch[1].toLowerCase() as "2d" | "3d"
      if (!isGameDevActive) {
        setGameType(detectedType)
        console.log(`Game type detected: ${detectedType}. Starting game dev flow.`)
      }
    }

    // Parse [STEP: <number>]
    const stepRegex = /\[STEP:\s*(\d+)\]/g
    let match
    let lastStep = -1

    while ((match = stepRegex.exec(content)) !== null) {
      const step = parseInt(match[1], 10)
      if (!isNaN(step)) {
        lastStep = step
      }
    }

    if (lastStep !== -1 && lastStep !== gameDevStep) {
      setGameDevStep(lastStep)
      console.log(`Game Dev Flow advanced to step: ${lastStep}`)
    }
  }

  // Helper to add streaming message
  const addStreamingMessage = (message: Message) => {
    // Add the final assistant message - this will append to existing messages including user messages
    // addMessage already saves to localStorage, so we just use it
    addMessage(message)
  }

  // Sync generatedFiles to builder when connected to project
  useEffect(() => {
    if (currentProject && currentSessionId) {
      // Update sync timestamp to notify builder of changes
      const syncKey = `project_${currentProject.id}_sync`
      const currentFiles = getGeneratedFiles()
      localStorage.setItem(syncKey, JSON.stringify({
        timestamp: Date.now(),
        sessionId: currentSessionId,
        files: currentFiles
      }))
    }
  }, [currentProject, currentSessionId, getGeneratedFiles])

  // Listen for file changes from builder (bidirectional sync)
  useEffect(() => {
    if (!currentProject || !currentSessionId) return

    const syncKey = `project_${currentProject.id}_sync`

    // Check for updates from builder every 2 seconds
    const syncInterval = setInterval(() => {
      const syncData = localStorage.getItem(syncKey)
      if (syncData) {
        try {
          const parsed = JSON.parse(syncData)
          const currentFiles = getGeneratedFiles()

          // Only update if the change came from builder (different sessionId) and files are different
          const lastCheck = localStorage.getItem(`${syncKey}_chat_lastCheck`)
          const lastCheckTime = lastCheck ? parseInt(lastCheck) : 0

          if (parsed.sessionId !== currentSessionId && parsed.timestamp > lastCheckTime && JSON.stringify(currentFiles) !== JSON.stringify(parsed.files)) {
            console.log('Chat: Syncing files from builder...')
            setGeneratedFiles(parsed.files)
            localStorage.setItem(`${syncKey}_chat_lastCheck`, parsed.timestamp.toString())
          }
        } catch (error) {
          console.error('Error syncing from builder:', error)
        }
      }
    }, 2000)

    return () => clearInterval(syncInterval)
  }, [currentProject, currentSessionId, getGeneratedFiles, setGeneratedFiles])

  // Generate title for the current session after first AI response
  const generateTitleForSession = async () => {
    if (!currentSessionId) return

    // Get fresh state to ensure we have the latest messages
    const state = useAppStore.getState()
    const currentSession = state.sessions.find(s => s.id === currentSessionId)
    if (!currentSession) return

    // Only generate if title is still "New Chat" or was generated from first user message
    const currentTitle = currentSession.title
    if (currentTitle !== "New Chat" && !currentTitle.includes("...") && currentTitle.length > 20) {
      // Title already seems to be set, skip
      return
    }

    try {
      // Get all messages including the new assistant message
      const allMessages = state.messages.length > 0 ? state.messages : currentSession.messages
      const assistantMessages = allMessages.filter(m => m.role === "assistant")

      // Only generate if we have at least one assistant message
      if (assistantMessages.length > 0) {
        const generatedTitle = await generateChatTitle(allMessages)
        updateSessionTitle(currentSessionId, generatedTitle)
      }
    } catch (error) {
      console.error("Error generating chat title:", error)
      // Don't throw - title generation failure shouldn't break the app
    }
  }

  return (
    <VoiceChatLayout>
      <div className="flex h-full w-full items-center justify-center bg-background">
        <div className="w-full max-w-[80%] h-full flex flex-col min-h-0">
          {/* Terminal Window */}
          <div className="flex-1 flex flex-col bg-background border-2 border-border shadow-2xl min-h-0">
            {/* Title Bar */}
            <div className="border-b border-border px-4 py-2 flex items-center justify-between shrink-0 bg-background relative">
              <div className="flex items-center gap-2">
                {currentProject && (
                  <div className="flex items-center gap-2 group relative">
                    <Link2 className="h-4 w-4 text-foreground" />
                    <span className="text-foreground font-mono text-xs font-semibold">{currentProject.name}</span>
                    <button
                      onClick={handleDisconnectProject}
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:bg-muted rounded"
                      title="Disconnect project"
                    >
                      <X className="h-3 w-3 text-foreground" />
                    </button>
                  </div>
                )}
              </div>
              <span className="text-foreground font-mono text-sm font-bold tracking-wider absolute left-1/2 transform -translate-x-1/2">KOYE BUILDER</span>
            </div>

            {/* Content Container - Chat */}
            {/* Messages Container */}
            <div className="flex-1 overflow-y-auto px-6 py-8 bg-background min-h-0">
              {messages.length === 0 && (
                <div className="flex h-full items-center justify-center">
                  <div className="text-center space-y-6 max-w-md">
                    <div className="mb-4 text-sm text-foreground/70 font-mono">
                      Last login: {new Date().toLocaleString()}
                    </div>
                    <div>
                      <h2 className="text-3xl font-bold text-foreground mb-2 tracking-tight font-mono">KOYE<span className="font-extrabold">_</span>AI</h2>
                      <p className="text-foreground/70 text-base leading-relaxed font-mono mb-6">
                        $ Describe your game asset and I'll help you create it! I can generate concept art, 3D models, textures, and more.
                      </p>
                      {!currentProject && (
                        <div className="flex gap-3 justify-center">
                          <button
                            onClick={() => setShowConnectDialog(true)}
                            className="flex items-center gap-2 text-xs font-mono hover:bg-muted px-4 py-2 rounded transition-colors bg-background text-foreground border-2 border-foreground shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor] font-bold"
                          >
                            <Folder className="h-3.5 w-3.5 text-foreground/70" />
                            Connect Project
                          </button>
                          <button
                            onClick={() => setShowCreateProjectDialog(true)}
                            className="flex items-center gap-2 text-xs font-mono hover:bg-muted px-4 py-2 rounded transition-colors bg-background text-foreground border-2 border-foreground shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor] font-bold"
                          >
                            <Plus className="h-3.5 w-3.5 text-foreground/70" />
                            Create Project
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-6">
                {Array.isArray(messages) && messages.map((message) => {
                  // Check if this message needs project connection prompt
                  const needsProjectConnection = message.role === "assistant" && message.content.includes('[CONNECT_PROJECT_REQUIRED]')

                  if (message.role === "assistant") {
                    return (
                      <ResponseMessage
                        key={message.id}
                        content={message.content}
                        images={message.images}
                        generatedImages={message.generatedImages}
                        sampleImages={message.sampleImages}
                        videos={message.videos}
                        showConnectPrompt={needsProjectConnection && !currentProject}
                        onConnectProject={() => setShowConnectDialog(true)}
                        onCreateProject={() => setShowCreateProjectDialog(true)}
                      />
                    )
                  } else {
                    return (
                      <MessageBubble
                        key={message.id}
                        role={message.role}
                        content={message.content}
                        images={message.images}
                      />
                    )
                  }
                })}

                {/* Model switching indicator */}
                {isGenerating && isSwitchingModel && (
                  <ResponseMessage
                    content=""
                    thinking={switchingMessage || "Switching models..."}
                    isThinking={true}
                    isSwitching={true}
                  />
                )}

                {/* Thinking state - show when thinking */}
                {isGenerating && isThinking && !isSwitchingModel && (
                  <ResponseMessage
                    content=""
                    thinking={thinkingText}
                    isThinking={true}
                  />
                )}

                {/* Streaming message - show when streaming */}
                {isGenerating && streamingMessageId && streamingContent && !isThinking && !isSwitchingModel && (
                  <ResponseMessage
                    key={streamingMessageId}
                    content={streamingContent}
                    isStreaming={true}
                  />
                )}

                {/* Fallback thinking state */}
                {isGenerating && !streamingMessageId && !isThinking && !streamingContent && !isSwitchingModel && (
                  <MessageBubble
                    role="assistant"
                    content=""
                    isThinking={true}
                  />
                )}

                {/* Image Generation Beam Animation - Removed as per user request */}
                {/* {isImageGenerating && (
                      <ImageGenerationBeam isGenerating={isImageGenerating} />
                    )} */}
              </div>


              <div ref={messagesEndRef} />
            </div>

            {/* Input Container */}
            <div className="shrink-0 border-t border-border bg-background px-6 py-4">
              <ChatInput
                onSend={handleSend}
                onStop={handleStop}
                disabled={isGenerating}
                isGenerating={isGenerating}
              />
            </div>
          </div>
        </div>
      </div>
      {/* Connect Project Dialog */}
      {showConnectDialog && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-background border-2 border-border w-full max-w-md p-6 shadow-2xl font-mono">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-foreground font-mono">Connect Project</h3>
              <button
                onClick={() => setShowConnectDialog(false)}
                className="p-2 hover:bg-muted rounded"
              >
                <X className="h-5 w-5 text-foreground" />
              </button>
            </div>

            <div className="mb-4">
              <p className="text-sm text-muted-foreground font-mono mb-2">
                Select a project to connect to this chat session. All generated files will be saved to this project.
              </p>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto border border-border p-2 mb-4">
              {isLoadingProjects ? (
                <div className="text-center py-4 text-muted-foreground font-mono text-sm">
                  Loading projects...
                </div>
              ) : projects.length === 0 ? (
                <div className="text-center py-4 text-muted-foreground font-mono text-sm">
                  No projects found.
                </div>
              ) : (
                projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => handleConnectProject(project)}
                    className={`w-full text-left px-3 py-2 hover:bg-muted flex items-center gap-2 font-mono text-sm transition-colors text-foreground ${currentProject?.id === project.id ? 'bg-muted font-bold' : ''}`}
                  >
                    <Folder className="h-4 w-4 text-muted-foreground" />
                    <span className="truncate">{project.name}</span>
                    {currentProject?.id === project.id && <span className="ml-auto text-xs text-muted-foreground">(Connected)</span>}
                  </button>
                ))
              )}
            </div>

            <div className="flex justify-end">
              <Button
                onClick={() => setShowConnectDialog(false)}
                variant="outline"
                className="border-2 border-foreground bg-background text-foreground hover:bg-muted font-mono text-xs font-bold shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor]"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Create Project Dialog */}
      {showCreateProjectDialog && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-background border-2 border-border w-full max-w-md p-6 shadow-2xl font-mono">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-foreground font-mono">Create Project</h3>
              <button
                onClick={() => {
                  setShowCreateProjectDialog(false)
                  setNewProjectName("")
                  setNewProjectDescription("")
                }}
                className="p-2 hover:bg-muted rounded"
              >
                <X className="h-5 w-5 text-foreground" />
              </button>
            </div>

            {/* GitHub Connection Check */}
            {(!githubConnection || !githubConnection.accessToken) && (
              <div className="mb-4 p-4 bg-yellow-50 border-2 border-yellow-600 rounded">
                <div className="flex flex-col gap-3">
                  <p className="text-yellow-800 text-sm font-mono font-bold">
                    GitHub Connection Required
                  </p>
                  <p className="text-yellow-700 text-xs font-mono">
                    You need to connect your GitHub account to create projects.
                  </p>
                  <Button
                    onClick={() => {
                      setShowCreateProjectDialog(false)
                      handleConnectGitHub()
                    }}
                    className="bg-yellow-600 text-white hover:bg-yellow-700 border-2 border-yellow-600 font-mono text-xs font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]"
                  >
                    Connect GitHub
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1 font-mono">
                  Project Name *
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Enter project name"
                  className="w-full border-2 border-border px-3 py-2 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground font-mono"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newProjectName.trim()) {
                      handleCreateProject()
                    } else if (e.key === 'Escape') {
                      setShowCreateProjectDialog(false)
                    }
                  }}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1 font-mono">
                  Description (optional)
                </label>
                <textarea
                  value={newProjectDescription}
                  onChange={(e) => setNewProjectDescription(e.target.value)}
                  placeholder="Enter project description"
                  rows={3}
                  className="w-full border-2 border-border px-3 py-2 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground font-mono resize-none"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim() || !githubConnection || !githubConnection.accessToken}
                  className="flex-1 bg-foreground text-background hover:bg-muted-foreground border-2 border-foreground font-mono text-xs font-bold shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Create & Connect
                </Button>
                <Button
                  onClick={() => {
                    setShowCreateProjectDialog(false)
                    setNewProjectName("")
                    setNewProjectDescription("")
                  }}
                  variant="outline"
                  className="flex-1 border-2 border-border bg-background text-foreground hover:bg-muted font-mono text-xs font-bold shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor]"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <GameDevFlowUI />
    </VoiceChatLayout>
  )
}
