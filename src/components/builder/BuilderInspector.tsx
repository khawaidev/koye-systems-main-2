import { ArrowRight, Box, FileText, Image as ImageIcon, Loader2, Music, Pencil, Send, Video, X } from "lucide-react"
import { useEffect, useState } from "react"
import { cn } from "../../lib/utils"
import { replaceBackgroundFromUrl } from "../../services/clipdrop"
import { create3DModelTask, queryTaskStatus } from "../../services/hitem3d"
import { getImageById } from "../../services/multiDbDataService"
import { editImage, prepareImageForEdit } from "../../services/pixazoImageEdit"
import { useAppStore } from "../../store/useAppStore"
import { analyzeImageBackground, isObjectLight } from "../../utils/imageAnalysis"

// Credit costs for 3D model generation
const CREDIT_COSTS = {
    "512": { base: 20, texture: 5 },
    "1024": { base: 50, texture: 10 },
    "1536": { base: 70, texture: 20 },
} as const

type Resolution = "512" | "1024" | "1536"

export function BuilderInspector() {
    const { selectedAsset, addGeneratedFile, setSelectedAsset } = useAppStore()

    // Image editing state
    const [isEditMode, setIsEditMode] = useState(false)
    const [editPrompt, setEditPrompt] = useState("")
    const [isEditingImage, setIsEditingImage] = useState(false)

    // 3D model generation state
    const [isGenerating3D, setIsGenerating3D] = useState(false)

    // Background warning dialog
    const [showBackgroundWarning, setShowBackgroundWarning] = useState(false)
    const [backgroundIssues, setBackgroundIssues] = useState<string[]>([])
    const [isReplacingBackground, setIsReplacingBackground] = useState(false)

    // Background comparison dialog
    const [showBackgroundComparison, setShowBackgroundComparison] = useState(false)
    const [originalImageUrl, setOriginalImageUrl] = useState("")
    const [newBackgroundImageUrl, setNewBackgroundImageUrl] = useState("")

    // 3D settings dialog
    const [show3DSettings, setShow3DSettings] = useState(false)
    const [resolution, setResolution] = useState<Resolution>("1024")
    const [withTexture, setWithTexture] = useState(true)
    const [imageUrlFor3D, setImageUrlFor3D] = useState("")

    // Resolved image URL (from DB if ID available)
    const [resolvedImageUrl, setResolvedImageUrl] = useState<string | undefined>(undefined)

    // Reset edit mode when selectedAsset changes
    useEffect(() => {
        setIsEditMode(false)
        setEditPrompt("")
    }, [selectedAsset])

    // Resolve image URL by ID if available
    useEffect(() => {
        const resolveImageUrl = async () => {
            if (!selectedAsset) {
                setResolvedImageUrl(undefined)
                return
            }

            const assetId = (selectedAsset as any).id
            if (assetId && (selectedAsset as any).type === 'image') {
                try {
                    const imageFromDb = await getImageById(assetId)
                    if (imageFromDb?.url) {
                        setResolvedImageUrl(imageFromDb.url)
                        return
                    }
                } catch (error) {
                    console.warn("Failed to resolve image by ID:", error)
                }
            }
            setResolvedImageUrl(undefined)
        }

        resolveImageUrl()
    }, [selectedAsset])

    // Calculate credit cost
    const creditCost = CREDIT_COSTS[resolution].base + (withTexture ? CREDIT_COSTS[resolution].texture : 0)

    if (!selectedAsset) {
        return (
            <div className="w-64 border-l-2 border-border bg-background flex flex-col h-full font-mono">
                <div className="px-4 py-3 border-b-2 border-border bg-muted/50">
                    <h3 className="text-xs font-bold text-foreground tracking-wider">INSPECTOR</h3>
                </div>
                <div className="flex-1 flex items-center justify-center p-8">
                    <div className="text-center">
                        <FileText className="h-12 w-12 mx-auto mb-3 text-muted-foreground" />
                        <p className="text-xs font-semibold text-muted-foreground mb-1">No file selected</p>
                        <p className="text-[10px] text-muted-foreground/70">Select a file to view properties</p>
                    </div>
                </div>
            </div>
        )
    }

    // Helper to determine icon and type label
    const getAssetInfo = (asset: any) => {
        if (asset.type === 'image' || asset.view) return { icon: ImageIcon, label: 'Image' }
        if (asset.type === 'model' || asset.format) return { icon: Box, label: '3D Model' }
        if (asset.type === 'video') return { icon: Video, label: 'Video' }
        if (asset.type === 'audio') return { icon: Music, label: 'Audio' }
        return { icon: FileText, label: 'File' }
    }

    const { icon: Icon, label } = getAssetInfo(selectedAsset)
    const name = (selectedAsset as any).name || (selectedAsset as any).path?.split('/').pop() || 'Unknown'
    const path = (selectedAsset as any).path || 'Unknown path'
    const size = (selectedAsset as any).size ? `${((selectedAsset as any).size / 1024).toFixed(2)} KB` : 'Unknown'
    const created = (selectedAsset as any).createdAt ? new Date((selectedAsset as any).createdAt).toLocaleString() : 'Unknown'

    const isImage = (selectedAsset as any).type === 'image'

    // Get the image URL - prioritize in this order:
    // 1. resolvedImageUrl (from DB lookup by ID - most accurate for project assets)
    // 2. generatedFiles[path] - contains actual Supabase storage URLs
    // 3. selectedAsset.url - may have the URL directly
    // 4. selectedAsset.content - fallback to content
    const assetPath = (selectedAsset as any).path
    const generatedFiles = useAppStore.getState().generatedFiles || {}

    let imageUrl: string | undefined = resolvedImageUrl

    if (!imageUrl && assetPath && generatedFiles && generatedFiles[assetPath]) {
        const fileContent = generatedFiles[assetPath]
        // Check if it's an actual image URL (http, https, data:, blob:)
        if (fileContent && (fileContent.startsWith('http') || fileContent.startsWith('data:image') || fileContent.startsWith('blob:'))) {
            imageUrl = fileContent
        }
    }

    // Fallback to asset properties if not found in generatedFiles
    if (!imageUrl) {
        imageUrl = (selectedAsset as any).url || (selectedAsset as any).content
    }

    // Handle image edit
    const handleEditImage = async () => {
        if (!editPrompt.trim() || !imageUrl) return

        setIsEditingImage(true)
        try {
            // Log the image being edited for debugging
            console.log("🖼️ Starting image edit with:")
            console.log("   - Selected Asset:", selectedAsset)
            console.log("   - Image URL (from url || content):", imageUrl)
            console.log("   - URL type:", imageUrl.startsWith('data:') ? 'Data URL' :
                imageUrl.startsWith('blob:') ? 'Blob URL' :
                    imageUrl.startsWith('http') ? 'HTTP URL' : 'Unknown')
            console.log("   - Prompt:", editPrompt)

            // Prepare image (convert blob URL to accessible URL if needed)
            const preparedImage = await prepareImageForEdit(imageUrl)
            console.log("   - Prepared Image URL:", preparedImage.substring(0, 100) + "...")

            // Call image edit API
            const editedImageUrl = await editImage({
                prompt: editPrompt,
                imageUrl: preparedImage,
            })

            // Generate a unique name for the edited image
            const timestamp = Date.now()
            const editedName = `edited_${timestamp}.png`
            const editedPath = `assets/images/${editedName}`

            // Add to generated files
            addGeneratedFile(editedPath, editedImageUrl)

            // Update the viewer to show the new edited image
            setSelectedAsset({
                name: editedName,
                path: editedPath,
                type: 'image',
                url: editedImageUrl,
                content: editedImageUrl,
            } as any)

            // Clear prompt but keep edit mode active
            setEditPrompt("")
            console.log("✅ Image edit completed successfully!")
        } catch (error) {
            console.error("Error editing image:", error)
            alert(`Failed to edit image: ${error instanceof Error ? error.message : 'Unknown error'}`)
        } finally {
            setIsEditingImage(false)
        }
    }

    // Handle generate 3D model button click
    const handleGenerate3DClick = async () => {
        if (!imageUrl) return

        setIsGenerating3D(true)
        try {
            // Analyze background
            const analysis = await analyzeImageBackground(imageUrl)

            if (!analysis.isValid) {
                // Show warning dialog
                setBackgroundIssues(analysis.issues)
                setShowBackgroundWarning(true)
                setIsGenerating3D(false)
                return
            }

            // Background is valid, proceed to settings
            setImageUrlFor3D(imageUrl)
            setShow3DSettings(true)
            setIsGenerating3D(false)
        } catch (error) {
            console.error("Error analyzing image:", error)
            alert(`Failed to analyze image: ${error instanceof Error ? error.message : 'Unknown error'}`)
            setIsGenerating3D(false)
        }
    }

    // Handle background replacement
    const handleReplaceBackground = async () => {
        if (!imageUrl) return

        setIsReplacingBackground(true)
        setShowBackgroundWarning(false)

        try {
            // Analyze to get object color
            const analysis = await analyzeImageBackground(imageUrl)
            const objectIsLight = isObjectLight(analysis.averageObjectColor)

            // Generate background prompt based on object color
            const bgPrompt = objectIsLight
                ? "clean solid dark gray background, plain, no gradient, uniform color"
                : "clean solid white background, plain, no gradient, uniform color"

            // Replace background
            const newImageUrl = await replaceBackgroundFromUrl(imageUrl, bgPrompt)

            // Store both for comparison
            setOriginalImageUrl(imageUrl)
            setNewBackgroundImageUrl(newImageUrl)
            setShowBackgroundComparison(true)
        } catch (error) {
            console.error("Error replacing background:", error)
            alert(`Failed to replace background: ${error instanceof Error ? error.message : 'Unknown error'}`)
        } finally {
            setIsReplacingBackground(false)
        }
    }

    // Handle proceed with new background
    const handleProceedWithNewBackground = () => {
        setShowBackgroundComparison(false)
        setImageUrlFor3D(newBackgroundImageUrl)
        setShow3DSettings(true)
    }

    // Handle 3D model generation
    const handleGenerate3D = async () => {
        if (!imageUrlFor3D) return

        setShow3DSettings(false)
        setIsGenerating3D(true)

        try {
            // Convert URL to File
            const response = await fetch(imageUrlFor3D)
            const blob = await response.blob()
            const imageFile = new File([blob], "image.png", { type: "image/png" })

            // Create task
            const taskId = await create3DModelTask({
                mode: "single",
                type: withTexture ? "both" : "mesh",
                resolution: resolution,
                format: "glb",
                images: [imageFile],
            })

            // Poll for completion
            let job = await queryTaskStatus(taskId)
            while (job.status === "pending" || job.status === "processing") {
                await new Promise(resolve => setTimeout(resolve, 3000))
                job = await queryTaskStatus(taskId)
            }

            if (job.status === "completed" && job.result?.modelUrl) {
                // Generate name for the model
                const timestamp = Date.now()
                const modelName = `model_${timestamp}.glb`
                const modelPath = `assets/models/${modelName}`

                // Add to generated files
                addGeneratedFile(modelPath, job.result.modelUrl)

                // Update viewer to show the new model
                setSelectedAsset({
                    name: modelName,
                    path: modelPath,
                    type: 'model',
                    url: job.result.modelUrl,
                    format: 'glb',
                    status: 'READY',
                } as any)

                alert("3D model generated successfully!")
            } else {
                throw new Error(job.error || "3D model generation failed")
            }
        } catch (error) {
            console.error("Error generating 3D model:", error)
            alert(`Failed to generate 3D model: ${error instanceof Error ? error.message : 'Unknown error'}`)
        } finally {
            setIsGenerating3D(false)
        }
    }

    const isProcessing = isEditingImage || isGenerating3D || isReplacingBackground

    return (
        <>
            <div className="w-64 border-l-2 border-border bg-background flex flex-col h-full font-mono">
                <div className="px-4 py-3 border-b-2 border-border bg-muted/50">
                    <div className="flex items-center gap-2 mb-2">
                        <Icon className="h-4 w-4 text-foreground" />
                        <span className="font-bold text-xs tracking-wider text-foreground">{label.toUpperCase()} INSPECTOR</span>
                    </div>
                    <div className="text-xs break-all font-bold text-foreground truncate" title={name}>{name}</div>
                </div>

                <div className="p-4 space-y-4 overflow-y-auto flex-1 bg-background">
                    <div>
                        <label className="block text-[10px] font-bold text-muted-foreground mb-1.5 tracking-wider uppercase">PATH</label>
                        <div className="text-xs break-all bg-muted/30 border border-border p-2 rounded font-mono text-foreground">{path}</div>
                    </div>

                    <div>
                        <label className="block text-[10px] font-bold text-muted-foreground mb-1.5 tracking-wider uppercase">TYPE</label>
                        <div className="text-xs font-semibold text-foreground uppercase">{label}</div>
                    </div>

                    {/* Dynamic properties based on type */}
                    {(selectedAsset as any).type === 'image' && (
                        <>
                            <div>
                                <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">DIMENSIONS</label>
                                <div className="text-xs font-semibold text-black">1024 x 1024</div>
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">FORMAT</label>
                                <div className="text-xs font-semibold text-black uppercase">PNG</div>
                            </div>
                        </>
                    )}

                    {(selectedAsset as any).type === 'model' && (
                        <>
                            <div>
                                <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">FORMAT</label>
                                <div className="text-xs font-semibold text-black uppercase">{(selectedAsset as any).format || 'GLB'}</div>
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">STATUS</label>
                                <div className="text-xs font-semibold text-black uppercase">{(selectedAsset as any).status || 'READY'}</div>
                            </div>
                        </>
                    )}

                    {/* Common metadata if available */}
                    <div>
                        <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">SIZE</label>
                        <div className="text-xs font-semibold text-black">{size}</div>
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-black/60 mb-1.5 tracking-wider uppercase">CREATED</label>
                        <div className="text-xs font-semibold text-black">{created}</div>
                    </div>
                </div>

                {/* Image action buttons */}
                {isImage && (
                    <div className="p-4 border-t-2 border-border space-y-2">
                        {/* Edit Image Button */}
                        <button
                            onClick={() => setIsEditMode(!isEditMode)}
                            disabled={isProcessing && !isEditMode}
                            className={cn(
                                "w-full px-3 py-2 text-xs font-bold transition-all duration-150",
                                "border-2 border-border shadow-[2px_2px_0px_0px_currentColor]",
                                "hover:scale-[1.02] active:scale-100 active:shadow-[1px_1px_0px_0px_currentColor]",
                                isEditMode
                                    ? "bg-foreground text-background"
                                    : "bg-background text-foreground",
                                isProcessing && !isEditMode && "opacity-50 cursor-not-allowed"
                            )}
                        >
                            {isEditMode ? (
                                <span className="flex items-center justify-center gap-2">
                                    <X className="h-3 w-3" />
                                    Close
                                </span>
                            ) : (
                                <span className="flex items-center justify-center gap-2">
                                    <Pencil className="h-3 w-3" />
                                    Edit Image
                                </span>
                            )}
                        </button>

                        {/* Generate 3D Model Button */}
                        <button
                            onClick={handleGenerate3DClick}
                            disabled={isProcessing}
                            className={cn(
                                "w-full px-3 py-2 text-xs font-bold transition-all duration-150",
                                "bg-foreground text-background border-2 border-border shadow-[2px_2px_0px_0px_hsl(var(--background)/0.3)]",
                                "hover:scale-[1.02] active:scale-100 active:shadow-[1px_1px_0px_0px_hsl(var(--background)/0.3)]",
                                isProcessing && "opacity-50 cursor-not-allowed"
                            )}
                        >
                            {isGenerating3D || isReplacingBackground ? (
                                <span className="flex items-center justify-center gap-2">
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    Loading...
                                </span>
                            ) : (
                                <span className="flex items-center justify-center gap-2">
                                    <Box className="h-3 w-3" />
                                    Generate 3D Model
                                </span>
                            )}
                        </button>
                    </div>
                )}
            </div>

            {/* Edit Image Input (fixed at bottom) */}
            {isEditMode && isImage && (
                <div className="fixed bottom-0 left-64 right-64 z-50 p-4 bg-white border-t-2 border-black shadow-lg animate-in slide-in-from-bottom-4">
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={editPrompt}
                            onChange={(e) => setEditPrompt(e.target.value)}
                            placeholder="Describe how to edit this image..."
                            disabled={isEditingImage}
                            className="flex-1 px-4 py-2 border-2 border-black font-mono text-sm text-black placeholder:text-black/50 bg-white focus:outline-none focus:ring-2 focus:ring-black"
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !isEditingImage && editPrompt.trim()) {
                                    handleEditImage()
                                }
                            }}
                        />
                        <button
                            onClick={handleEditImage}
                            disabled={isEditingImage || !editPrompt.trim()}
                            className={cn(
                                "px-4 py-2 border-2 border-black font-bold text-sm transition-all",
                                "bg-black text-white hover:bg-gray-800",
                                (isEditingImage || !editPrompt.trim()) && "opacity-50 cursor-not-allowed"
                            )}
                        >
                            {isEditingImage ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Send className="h-4 w-4" />
                            )}
                        </button>
                    </div>
                </div>
            )}

            {/* Background Warning Dialog */}
            {showBackgroundWarning && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white border-2 border-black p-6 max-w-md w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                        <h3 className="text-lg font-bold text-black mb-4 font-mono">⚠️ Background Issue Detected</h3>
                        <div className="space-y-2 mb-6">
                            {backgroundIssues.map((issue, i) => (
                                <p key={i} className="text-sm text-black/70 font-mono">• {issue}</p>
                            ))}
                        </div>
                        <p className="text-sm text-black mb-6 font-mono">
                            Would you like to generate a clean background for better 3D model results?
                        </p>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setShowBackgroundWarning(false)}
                                className="flex-1 px-4 py-2 border-2 border-black bg-white text-black font-mono text-sm font-bold hover:bg-gray-100"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleReplaceBackground}
                                className="flex-1 px-4 py-2 border-2 border-black bg-black text-white font-mono text-sm font-bold hover:bg-gray-800"
                            >
                                Yes, Fix Background
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Background Comparison Dialog */}
            {showBackgroundComparison && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white border-2 border-black p-6 max-w-2xl w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                        <h3 className="text-lg font-bold text-black mb-4 font-mono">Background Comparison</h3>
                        <div className="flex items-center gap-4 mb-6">
                            <div className="flex-1">
                                <p className="text-xs font-bold text-black/60 mb-2 font-mono">ORIGINAL</p>
                                <img
                                    src={originalImageUrl}
                                    alt="Original"
                                    className="w-full h-48 object-contain border-2 border-black bg-gray-100"
                                />
                            </div>
                            <ArrowRight className="h-8 w-8 text-black shrink-0" />
                            <div className="flex-1">
                                <p className="text-xs font-bold text-black/60 mb-2 font-mono">NEW BACKGROUND</p>
                                <img
                                    src={newBackgroundImageUrl}
                                    alt="New Background"
                                    className="w-full h-48 object-contain border-2 border-black bg-gray-100"
                                />
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setShowBackgroundComparison(false)}
                                className="flex-1 px-4 py-2 border-2 border-black bg-white text-black font-mono text-sm font-bold hover:bg-gray-100"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleProceedWithNewBackground}
                                className="flex-1 px-4 py-2 border-2 border-black bg-black text-white font-mono text-sm font-bold hover:bg-gray-800"
                            >
                                Proceed
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 3D Settings Dialog */}
            {show3DSettings && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white border-2 border-black p-6 max-w-md w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                        <h3 className="text-lg font-bold text-black mb-4 font-mono">3D Model Settings</h3>

                        {/* Resolution */}
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-black/60 mb-2 font-mono uppercase">Resolution</label>
                            <div className="flex gap-2">
                                {(["512", "1024", "1536"] as Resolution[]).map((res) => (
                                    <button
                                        key={res}
                                        onClick={() => setResolution(res)}
                                        className={cn(
                                            "flex-1 px-3 py-2 border-2 border-black font-mono text-sm font-bold transition-all",
                                            resolution === res
                                                ? "bg-black text-white"
                                                : "bg-white text-black hover:bg-gray-100"
                                        )}
                                    >
                                        {res}p
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Texture Toggle */}
                        <div className="mb-6">
                            <label className="block text-xs font-bold text-black/60 mb-2 font-mono uppercase">Texture</label>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setWithTexture(true)}
                                    className={cn(
                                        "flex-1 px-3 py-2 border-2 border-black font-mono text-sm font-bold transition-all",
                                        withTexture
                                            ? "bg-black text-white"
                                            : "bg-white text-black hover:bg-gray-100"
                                    )}
                                >
                                    Textured
                                </button>
                                <button
                                    onClick={() => setWithTexture(false)}
                                    className={cn(
                                        "flex-1 px-3 py-2 border-2 border-black font-mono text-sm font-bold transition-all",
                                        !withTexture
                                            ? "bg-black text-white"
                                            : "bg-white text-black hover:bg-gray-100"
                                    )}
                                >
                                    Non-Textured
                                </button>
                            </div>
                        </div>

                        {/* Credit Cost */}
                        <div className="mb-6 p-3 border-2 border-black bg-gray-50">
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-bold text-black/60 font-mono uppercase">Credit Cost</span>
                                <span className="text-lg font-bold text-black font-mono">{creditCost} credits</span>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <button
                                onClick={() => setShow3DSettings(false)}
                                className="flex-1 px-4 py-2 border-2 border-black bg-white text-black font-mono text-sm font-bold hover:bg-gray-100"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleGenerate3D}
                                className="flex-1 px-4 py-2 border-2 border-black bg-black text-white font-mono text-sm font-bold hover:bg-gray-800"
                            >
                                Generate
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Loading Overlay for Background Replacement */}
            {isReplacingBackground && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white border-2 border-black p-6 flex items-center gap-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                        <Loader2 className="h-6 w-6 animate-spin text-black" />
                        <span className="font-mono text-sm font-bold text-black">Replacing background...</span>
                    </div>
                </div>
            )}
        </>
    )
}
