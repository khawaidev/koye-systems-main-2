import React from "react"
import ReactMarkdown from "react-markdown"
import { cn } from "../../lib/utils"
import { PixelImage } from "../ui/pixel-image"
import { ChatAvatar } from "./VoiceChatLayout"

interface MessageBubbleProps {
  role: "user" | "assistant"
  content: string
  images?: string[]
  isThinking?: boolean
  className?: string
}

export function MessageBubble({
  role,
  content,
  images,
  isThinking = false,
  className,
}: MessageBubbleProps) {
  const isUser = role === "user"
  const agentState = isThinking ? "thinking" : "idle"

  return (
    <div
      className={cn(
        "flex gap-4",
        isUser ? "flex-row-reverse" : "flex-row",
        className
      )}
    >
      <ChatAvatar role={role} agentState={agentState} />

      <div
        className={cn(
          "flex flex-col gap-3",
          isUser ? "items-end max-w-[65%]" : "items-start max-w-[85%]"
        )}
      >
        {images && images.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {images.map((img, idx) => (
              <PixelImage
                key={idx}
                src={img}
                alt={`Attachment ${idx + 1}`}
                className="h-36 w-36 rounded-lg border border-border shadow-md"
              />
            ))}
          </div>
        )}

        <div
          className={cn(
            "rounded-lg shadow-md transition-all font-mono text-sm",
            isUser
              ? "px-3 py-1 text-foreground bg-background border border-border"
              : "px-4 py-3 text-foreground bg-transparent"
          )}
        >
          {isThinking ? (
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground">$ thinking...</span>
              <span className="inline-block w-2 h-4 bg-foreground animate-pulse"></span>
            </div>
          ) : (
            <div className="prose prose-sm max-w-none 
              prose-headings:text-foreground prose-headings:font-semibold prose-headings:mb-2 prose-headings:mt-3
              prose-p:text-foreground prose-p:leading-relaxed prose-p:my-2 prose-p:font-mono prose-p:text-sm
              prose-strong:text-foreground prose-strong:font-semibold
              prose-code:text-foreground prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-code:font-mono prose-code:border-0
              prose-pre:bg-muted prose-pre:border prose-pre:border-border prose-pre:rounded prose-pre:p-3 prose-pre:my-2
              prose-ul:text-foreground prose-ul:my-2 prose-ul:space-y-1
              prose-ol:text-foreground prose-ol:my-2 prose-ol:space-y-1
              prose-li:text-foreground
              prose-a:text-foreground prose-a:underline
              prose-blockquote:text-foreground prose-blockquote:border-l-foreground prose-blockquote:pl-4 prose-blockquote:my-2">
              <ReactMarkdown
                components={{
                  p: ({ children }) => {
                    return (
                      <p className="leading-relaxed my-2 font-mono text-sm text-foreground">
                        {React.Children.map(children, (child) => {
                          if (typeof child === "string") {
                            // Split by whitespace to find potential mentions, but preserve whitespace
                            // Regex to match @filename (simplified: @ followed by non-whitespace)
                            const parts = child.split(/(@[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)/g)
                            return parts.map((part, i) => {
                              if (part.match(/^@[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+$/)) {
                                return (
                                  <span
                                    key={i}
                                    className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs"
                                  >
                                    <span className="mr-1">📄</span>
                                    {part}
                                  </span>
                                )
                              }
                              return part
                            })
                          }
                          return child
                        })}
                      </p>
                    )
                  },
                  code: ({ children, className }) => {
                    const isInline = !className
                    return isInline ? (
                      <code className="bg-muted text-foreground px-1 py-0.5 rounded text-xs font-mono">
                        {children}
                      </code>
                    ) : (
                      <code className="block bg-transparent text-foreground px-0 py-0 text-sm font-mono">
                        {children}
                      </code>
                    )
                  },
                  pre: ({ children }) => (
                    <pre className="bg-muted border border-border p-3 rounded overflow-x-auto my-2 text-sm font-mono leading-relaxed">
                      {children}
                    </pre>
                  ),
                }}
              >
                {content.replace(/\[STEP:\s*\d+\]/g, "")}
              </ReactMarkdown>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
