import { Folder, Plus } from "lucide-react"
import { Button } from "../ui/button"

interface ConnectProjectPromptProps {
    onConnectClick: () => void
    onCreateClick: () => void
}

export function ConnectProjectPrompt({ onConnectClick, onCreateClick }: ConnectProjectPromptProps) {
    return (
        <div className="flex flex-col gap-3 p-4 bg-black/5 border-2 border-black rounded-lg">
            <p className="text-sm font-mono font-bold text-black">
                🔗 Project Connection Required
            </p>
            <p className="text-xs font-mono text-black/70">
                To save and organize your game assets, please connect or create a project.
            </p>
            <div className="flex gap-2">
                <Button
                    onClick={onConnectClick}
                    className="flex items-center gap-2 text-xs font-mono bg-white text-black border-2 border-black hover:bg-black hover:text-white transition-colors shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]"
                >
                    <Folder className="h-3.5 w-3.5" />
                    Connect Project
                </Button>
                <Button
                    onClick={onCreateClick}
                    className="flex items-center gap-2 text-xs font-mono bg-white text-black border-2 border-black hover:bg-black hover:text-white transition-colors shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]"
                >
                    <Plus className="h-3.5 w-3.5" />
                    Create Project
                </Button>
            </div>
        </div>
    )
}
