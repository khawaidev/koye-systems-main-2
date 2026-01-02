import { ChevronLeft, File, Folder, History, MessageSquare, Plus, Trash2, X } from "lucide-react"
import React, { useEffect, useState } from "react"
import { cn } from "../../lib/utils"
import { useAppStore } from "../../store/useAppStore"
import { Button } from "../ui/button"
import { FileSystemSidebar } from "./FileSystemSidebar"

interface LeftSidebarProps {
  isOpen: boolean
  onToggle: () => void
}

export function LeftSidebar({ isOpen, onToggle }: LeftSidebarProps) {
  const {
    sessions,
    currentSessionId,
    createNewSession,
    switchSession,
    deleteSession,
    leftSidebarMode,
    setLeftSidebarMode,
    generatedFiles,
    images,
    currentModel,
    selectedAsset,
    setSelectedAsset,
    currentProject
  } = useAppStore()
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null)
  const [sessionTitle, setSessionTitle] = useState<string>("")
  const [selectedFile, setSelectedFile] = useState<string | null>(null)

  const handleNewChat = () => {
    createNewSession()
  }

  const handleDeleteClick = (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation()
    const session = sessions.find(s => s.id === chatId)
    setSessionToDelete(chatId)
    setSessionTitle(session?.title || "this chat")
    setShowDeleteConfirm(true)
  }

  const handleConfirmDelete = () => {
    if (sessionToDelete) {
      deleteSession(sessionToDelete)
      setShowDeleteConfirm(false)
      setSessionToDelete(null)
      setSessionTitle("")
    }
  }

  const handleCancelDelete = () => {
    setShowDeleteConfirm(false)
    setSessionToDelete(null)
    setSessionTitle("")
  }

  const handleSessionClick = (sessionId: string) => {
    if (sessionId !== currentSessionId) {
      switchSession(sessionId)
    }
  }

  // Sync selectedFile with selectedAsset to ensure toggle and play button are visible
  // This is critical - whenever a file is selected, we MUST set selectedAsset
  useEffect(() => {
    if (leftSidebarMode === "file" && selectedFile) {
      console.log('Sync effect: leftSidebarMode is "file", selectedFile is:', selectedFile)

      // Always ensure selectedAsset is set when a file is selected
      // Check if selectedAsset already matches selectedFile
      const currentAssetPath = (selectedAsset as any)?.path
      if (currentAssetPath === selectedFile) {
        console.log('selectedAsset already matches selectedFile, skipping update')
        // Already in sync, but verify it's still valid
        if (!selectedAsset) {
          console.log('But selectedAsset is null/undefined! Setting it now...')
          // Force update below
        } else {
          return
        }
      }

      // Find the file data from generatedFiles, images, or models
      const fileName = selectedFile.split('/').pop() || selectedFile
      console.log('Building asset data for file:', fileName, 'path:', selectedFile)

      // Check if it's a generated file
      if (generatedFiles[selectedFile]) {
        const assetData = {
          name: fileName,
          path: selectedFile,
          type: 'code',
          content: generatedFiles[selectedFile]
        }
        console.log('✓ Setting selectedAsset from generatedFiles:', assetData)
        setSelectedAsset(assetData as any)
        return
      }

      // Check if it's an image - need to match more flexibly
      const image = images.find((img, index) => {
        const imageName = `image_${index + 1}_${img.view}.png`
        const imagePath = `assets/images/${imageName}`
        return selectedFile === imagePath ||
          selectedFile.includes(imageName) ||
          selectedFile.endsWith(`/${imageName}`)
      })
      if (image) {
        const assetData = {
          ...image,
          name: fileName,
          path: selectedFile,
          type: 'image'
        }
        console.log('✓ Setting selectedAsset from images:', assetData)
        setSelectedAsset(assetData as any)
        return
      }

      // Check if it's a model
      if (currentModel && (selectedFile.includes('model') || selectedFile.includes('.glb') || selectedFile.includes('.obj'))) {
        const assetData = {
          ...currentModel,
          name: fileName,
          path: selectedFile,
          type: 'model'
        }
        console.log('✓ Setting selectedAsset from model:', assetData)
        setSelectedAsset(assetData as any)
        return
      }

      // Default: create a basic asset object - ALWAYS do this to ensure toggle is visible
      const assetData = {
        name: fileName,
        path: selectedFile,
        type: 'file'
      }
      console.log('✓ Setting selectedAsset (default fallback):', assetData)
      setSelectedAsset(assetData as any)
    }
  }, [leftSidebarMode, selectedFile, selectedAsset, generatedFiles, images, currentModel, setSelectedAsset])

  return (
    <div className={cn(
      "flex h-full flex-col border-r-2 border-border bg-background transition-all duration-300 font-mono relative",
      isOpen ? "w-64" : "w-16"
    )}>
      {/* Terminal Title Bar */}
      <div className={cn(
        "border-b-2 border-border shrink-0 relative",
        isOpen ? "px-4 py-2" : "h-14"
      )}>
        {isOpen ? (
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-bold text-foreground tracking-wider">SIDEBAR</span>
            {/* Close Button */}
            <button
              onClick={onToggle}
              className="p-1 hover:bg-muted rounded transition-colors"
              aria-label="Close sidebar"
            >
              <ChevronLeft className="h-4 w-4 text-foreground" />
            </button>
          </div>
        ) : (
          /* Closed state: Show ">" arrow in top-left corner */
          <button
            onClick={onToggle}
            className="absolute left-1 top-1 p-1 hover:bg-muted transition-colors"
            aria-label="Open sidebar"
          >
            <span className="text-foreground font-bold text-lg leading-none">&gt;</span>
          </button>
        )}
      </div>

      {/* New Chat / Create File Buttons */}
      {isOpen && (
        <div className="p-4 border-b-2 border-border">
          {leftSidebarMode === "chat" ? (
            <Button
              onClick={handleNewChat}
              className="w-full bg-background text-foreground hover:bg-muted font-mono text-xs font-bold border-2 border-foreground shadow-[2px_2px_0px_0px_currentColor] hover:shadow-[1px_1px_0px_0px_currentColor] transition-all"
            >
              <Plus className="mr-2 h-3.5 w-3.5" />
              $ new_chat
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                className="flex-1 bg-background text-foreground hover:bg-muted font-mono text-xs border border-border"
                size="sm"
              >
                <File className="mr-1 h-3 w-3" />
                New File
              </Button>
              <Button
                className="flex-1 bg-background text-foreground hover:bg-muted font-mono text-xs border border-border"
                size="sm"
              >
                <Folder className="mr-1 h-3 w-3" />
                New Folder
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Content Section */}
      {isOpen && (
        <div className="flex-1 overflow-y-auto bg-background">
          {leftSidebarMode === "chat" ? (
            <div className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <History className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground font-mono">$ history</h3>
              </div>

              {/* Chat Sessions */}
              {sessions.length === 0 && (
                <div className="text-center py-8">
                  <MessageSquare className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground font-mono">$ no_history</p>
                  <p className="text-xs text-muted-foreground mt-1 font-mono">$ start_new_conversation</p>
                </div>
              )}

              {sessions.map((session) => {
                const isActive = session.id === currentSessionId
                const lastMessage = session.messages[session.messages.length - 1]
                const preview = lastMessage?.content.substring(0, 50) || "No messages"

                return (
                  <div
                    key={session.id}
                    onClick={() => handleSessionClick(session.id)}
                    className={cn(
                      "group relative mb-2 rounded-lg border border-border p-3 transition-colors cursor-pointer font-mono",
                      isActive
                        ? "bg-foreground text-background hover:bg-muted-foreground"
                        : "bg-background text-foreground hover:bg-muted"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <MessageSquare className={cn(
                            "h-3 w-3 shrink-0",
                            isActive ? "text-background" : "text-muted-foreground"
                          )} />
                          <p className={cn(
                            "text-sm font-medium truncate",
                            isActive ? "text-background" : "text-foreground"
                          )}>
                            {session.title}
                          </p>
                        </div>
                        <p className={cn(
                          "text-xs line-clamp-2",
                          isActive ? "text-background/70" : "text-muted-foreground"
                        )}>
                          {preview}
                        </p>
                        <p className={cn(
                          "text-xs mt-1",
                          isActive ? "text-background/60" : "text-muted-foreground"
                        )}>
                          {session.updatedAt.toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        onClick={(e) => handleDeleteClick(e, session.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-muted rounded"
                      >
                        <Trash2 className={cn(
                          "h-3 w-3",
                          isActive ? "text-background/70 hover:text-background" : "text-muted-foreground hover:text-foreground"
                        )} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            /* File System View */
            <div className="h-full">
              <FileSystemSidebar
                files={generatedFiles}
                images={images}
                models={currentModel ? [currentModel] : []}
                selectedFile={selectedFile}
                onSelectFile={(path: string, _type: "file" | "asset", data?: any) => {
                  console.log('File selected:', path, 'Data:', data)
                  setSelectedFile(path)
                  // Always set selectedAsset when a file is selected to make controls visible
                  // Ensure we have a proper asset object with required fields
                  let assetData = data

                  // If no data is provided, create a basic asset object for code files
                  if (!assetData) {
                    assetData = {
                      name: path.split('/').pop() || path,
                      path: path,
                      type: 'code',
                      content: generatedFiles[path] || ''
                    }
                  }

                  // Ensure the asset object has all necessary properties
                  const fullAssetData = {
                    ...assetData,
                    name: assetData.name || path.split('/').pop() || path,
                    path: assetData.path || path,
                    type: assetData.type || 'file'
                  }

                  console.log('Setting selectedAsset to:', fullAssetData)
                  // Always set selectedAsset to ensure toggle and play button are visible
                  setSelectedAsset(fullAssetData as any)
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border-2 border-border shadow-2xl max-w-md w-full mx-4">
            {/* Terminal Title Bar */}
            <div className="border-b-2 border-border px-4 py-2 flex items-center justify-between">
              <span className="text-sm font-bold text-foreground font-mono">CONFIRM DELETE</span>
              <button
                onClick={handleCancelDelete}
                className="p-1 hover:bg-muted rounded transition-colors"
              >
                <X className="h-4 w-4 text-foreground" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 font-mono">
              <p className="text-foreground mb-4">
                Are you sure you want to delete <span className="font-bold">"{sessionTitle}"</span>?
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                This action cannot be undone. All messages in this chat will be permanently deleted.
              </p>

              {/* Buttons */}
              <div className="flex gap-3">
                <Button
                  onClick={handleConfirmDelete}
                  className="flex-1 bg-foreground text-background hover:bg-muted-foreground font-mono text-sm border border-foreground"
                >
                  $ delete
                </Button>
                <Button
                  onClick={handleCancelDelete}
                  variant="outline"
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
