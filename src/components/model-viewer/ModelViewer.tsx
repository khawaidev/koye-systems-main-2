import React, { Suspense, useRef, useEffect, useState, useCallback } from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls, PerspectiveCamera, useGLTF } from "@react-three/drei"
import type { Model, Image } from "../../store/useAppStore"
import { Button } from "../ui/button"
import { 
  Download, 
  Share2, 
  X, 
  ThumbsUp, 
  ThumbsDown, 
  Star,
  ChevronRight,
  Settings,
  Globe
} from "lucide-react"
import { useAppStore } from "../../store/useAppStore"

interface ModelViewerProps {
  model: Model | null
  onExport?: (format: "glb" | "fbx" | "obj") => void
  onClose?: () => void
}

interface ModelGeometry {
  vertices: number
  faces: number
}

function ModelLoader({ url, onGeometryLoaded }: { url: string; onGeometryLoaded?: (geometry: ModelGeometry) => void }) {
  const { scene } = useGLTF(url)
  
  useEffect(() => {
    if (onGeometryLoaded) {
      let totalVertices = 0
      let totalFaces = 0
      
      scene.traverse((child: any) => {
        if (child.isMesh && child.geometry) {
          const geometry = child.geometry
          if (geometry.attributes.position) {
            totalVertices += geometry.attributes.position.count
          }
          if (geometry.index) {
            totalFaces += geometry.index.count / 3
          } else if (geometry.attributes.position) {
            totalFaces += geometry.attributes.position.count / 3
          }
        }
      })
      
      onGeometryLoaded({
        vertices: totalVertices,
        faces: Math.floor(totalFaces)
      })
    }
  }, [scene, onGeometryLoaded])
  
  return <primitive object={scene} />
}

function ModelScene({ modelUrl, onGeometryLoaded }: { modelUrl: string; onGeometryLoaded?: (geometry: ModelGeometry) => void }) {
  const controlsRef = useRef<any>(null)

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 5]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 10, 5]} intensity={1} />
      <Suspense fallback={null}>
        <ModelLoader url={modelUrl} onGeometryLoaded={onGeometryLoaded} />
      </Suspense>
      <OrbitControls
        ref={controlsRef}
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
      />
    </>
  )
}

export function ModelViewer({ model, onExport, onClose }: ModelViewerProps) {
  const { images } = useAppStore()
  const [geometry, setGeometry] = useState<ModelGeometry | null>(null)
  const [freeRetries, setFreeRetries] = useState(3)
  const [selectedView, setSelectedView] = useState(0)
  const [isLiked, setIsLiked] = useState(false)
  const [isDisliked, setIsDisliked] = useState(false)
  const [isStarred, setIsStarred] = useState(false)

  // Get reference image (front view)
  const referenceImage = images.find(img => img.view === "front")

  const handleGeometryLoaded = useCallback((geo: ModelGeometry) => {
    setGeometry(geo)
  }, [])

  const handleDownload = () => {
    if (onExport && model) {
      onExport(model.format || "glb")
    }
  }

  const handleShare = () => {
    // Share functionality
    if (navigator.share && model) {
      navigator.share({
        title: "3D Model",
        text: "Check out this 3D model!",
        url: model.url
      }).catch(() => {
        // Fallback: copy to clipboard
        navigator.clipboard.writeText(model.url)
      })
    } else if (model) {
      navigator.clipboard.writeText(model.url)
    }
  }

  const handleRetry = () => {
    if (freeRetries > 0) {
      setFreeRetries(prev => prev - 1)
      // Trigger regeneration logic here
    }
  }

  if (!model) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-900">
        <p className="text-white/60">No model loaded</p>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full flex-col bg-gray-900">
      {/* Top Bar */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4">
        <button
          onClick={onClose}
          className="rounded-full bg-black/50 p-2 text-white hover:bg-black/70 transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 rounded-full bg-green-500/20 px-4 py-2 border border-green-500/30">
            <div className="h-6 w-6 rounded-full bg-green-500 flex items-center justify-center">
              <span className="text-white text-xs font-bold">0</span>
            </div>
            <span className="text-white text-sm font-medium">Subscribe</span>
          </div>
          
          <Button
            variant="ghost"
            size="sm"
            className="text-white/80 hover:text-white hover:bg-white/10"
          >
            <Globe className="h-4 w-4 mr-2" />
            English
          </Button>
          
          <button className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20 transition-colors">
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 pt-16 pb-20">
        {/* 3D Viewer - Center */}
        <div className="flex-1 relative bg-gray-900">
          <Canvas className="w-full h-full">
            <ModelScene modelUrl={model.url} onGeometryLoaded={handleGeometryLoaded} />
          </Canvas>
        </div>

        {/* Right Sidebar */}
        <div className="w-80 shrink-0 bg-gray-800/50 border-l border-white/10 p-6 overflow-y-auto">
          {/* Reference Image */}
          {referenceImage && (
            <div className="mb-6">
              <h3 className="text-white text-sm font-medium mb-3">Reference Image</h3>
              <div className="relative w-full aspect-square rounded-lg overflow-hidden border border-white/10">
                <img
                  src={referenceImage.url}
                  alt="Reference"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          )}

          {/* Geometry Information */}
          <div className="mb-6">
            <h3 className="text-white text-sm font-medium mb-3">Geometry Information</h3>
            <div className="space-y-2 text-white/80 text-sm">
              <div className="flex justify-between">
                <span>Vertices:</span>
                <span className="text-white font-mono">
                  {geometry ? geometry.vertices.toLocaleString() : "Loading..."}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Faces:</span>
                <span className="text-white font-mono">
                  {geometry ? geometry.faces.toLocaleString() : "Loading..."}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Model Version:</span>
                <span className="text-white">v1.5</span>
              </div>
              <div className="flex justify-between">
                <span>Resolution:</span>
                <span className="text-white">1536P3</span>
              </div>
            </div>
          </div>

          {/* Texture Information */}
          <div className="mb-6">
            <h3 className="text-white text-sm font-medium mb-3">Texture Information</h3>
            <div className="space-y-2 text-white/80 text-sm">
              <div className="flex justify-between">
                <span>Texture UV:</span>
                <span className="text-white font-mono">4096*4096</span>
              </div>
            </div>
          </div>

          {/* Format */}
          <div className="mb-6">
            <h3 className="text-white text-sm font-medium mb-3">Format</h3>
            <Button
              variant="outline"
              className="w-full justify-between bg-white/5 border-white/20 text-white hover:bg-white/10"
            >
              <span className="uppercase">{model.format || "glb"}</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {/* Action Buttons */}
          <div className="space-y-3">
            <Button
              onClick={handleRetry}
              disabled={freeRetries === 0}
              variant="outline"
              className="w-full bg-white/5 border-white/20 text-white hover:bg-white/10 disabled:opacity-50"
            >
              Free Retry | {freeRetries}
            </Button>

            <Button
              onClick={handleDownload}
              className="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-6 text-base"
            >
              <Download className="h-5 w-5 mr-2" />
              Download
            </Button>

            <div className="relative">
              <Button
                onClick={handleShare}
                className="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-6 text-base"
              >
                <Share2 className="h-5 w-5 mr-2" />
                Share
              </Button>
              <div className="absolute -top-2 -right-2 bg-yellow-500 text-black text-xs font-bold px-2 py-0.5 rounded-full">
                +50
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4 bg-gray-900/80 backdrop-blur-sm border-t border-white/10">
        <div className="flex items-center gap-4">
          <div className="text-white font-semibold text-lg">Hitem3</div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setIsLiked(!isLiked)
                setIsDisliked(false)
              }}
              className={`p-2 rounded-full transition-colors ${
                isLiked ? "bg-green-500/20 text-green-400" : "bg-white/10 text-white/60 hover:bg-white/20"
              }`}
              aria-label="Like"
            >
              <ThumbsUp className="h-5 w-5" />
            </button>
            <button
              onClick={() => {
                setIsDisliked(!isDisliked)
                setIsLiked(false)
              }}
              className={`p-2 rounded-full transition-colors ${
                isDisliked ? "bg-red-500/20 text-red-400" : "bg-white/10 text-white/60 hover:bg-white/20"
              }`}
              aria-label="Dislike"
            >
              <ThumbsDown className="h-5 w-5" />
            </button>
            <button
              onClick={() => setIsStarred(!isStarred)}
              className={`p-2 rounded-full transition-colors ${
                isStarred ? "bg-yellow-500/20 text-yellow-400" : "bg-white/10 text-white/60 hover:bg-white/20"
              }`}
              aria-label="Star"
            >
              <Star className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Camera View Icons */}
        <div className="flex items-center gap-2">
          {[0, 1, 2, 3].map((index) => (
            <button
              key={index}
              onClick={() => setSelectedView(index)}
              className={`h-10 w-10 rounded-full transition-all ${
                selectedView === index
                  ? "bg-white text-gray-900"
                  : "bg-white/10 text-white/60 hover:bg-white/20"
              }`}
              aria-label={`View ${index + 1}`}
            >
              {index + 1}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
