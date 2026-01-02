// Meshy API Service
// Based on: https://api.meshy.ai/docs

const MESHY_API_BASE = "https://api.meshy.ai"

// Get API key from environment (supports fallback keys)
function getApiKey(): string {
  // Try primary key first
  let apiKey = import.meta.env.VITE_MESHY_API_KEY || ""

  // Try fallback keys if primary not found
  if (!apiKey) {
    for (let i = 1; i <= 10; i++) {
      const fallbackKey = import.meta.env[`VITE_MESHY_API_KEY${i}`] || ""
      if (fallbackKey) {
        apiKey = fallbackKey
        break
      }
    }
  }

  if (!apiKey) {
    throw new Error("Meshy API key is required. Set VITE_MESHY_API_KEY in your .env file")
  }

  return apiKey
}

export interface RiggingTask {
  id: string
  status: "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED"
  progress: number
  created_at: number
  started_at: number
  finished_at: number
  expires_at: number
  task_error: {
    message: string
  }
  result?: {
    rigged_character_fbx_url?: string
    rigged_character_glb_url?: string
    basic_animations?: {
      walking_glb_url?: string
      walking_fbx_url?: string
      walking_armature_glb_url?: string
      running_glb_url?: string
      running_fbx_url?: string
      running_armature_glb_url?: string
    }
  }
  preceding_tasks: number
}

export interface CreateRiggingTaskOptions {
  input_task_id?: string
  model_url?: string
  height_meters?: number
  texture_image_url?: string
}

/**
 * Create a rigging task
 * @param options - Rigging task options
 * @returns Task ID
 */
export async function createRiggingTask(options: CreateRiggingTaskOptions): Promise<string> {
  const apiKey = getApiKey()

  if (!options.input_task_id && !options.model_url) {
    throw new Error("Either input_task_id or model_url must be provided")
  }

  const payload: any = {}
  if (options.input_task_id) {
    payload.input_task_id = options.input_task_id
  }
  if (options.model_url) {
    payload.model_url = options.model_url
  }
  if (options.height_meters !== undefined) {
    payload.height_meters = options.height_meters
  }
  if (options.texture_image_url) {
    payload.texture_image_url = options.texture_image_url
  }

  const response = await fetch(`${MESHY_API_BASE}/openapi/v1/rigging`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    let errorMessage = "Unknown error"
    try {
      const errorData = await response.json()
      errorMessage = errorData.message || errorData.error || response.statusText
    } catch {
      errorMessage = response.statusText
    }

    // Provide user-friendly error messages for common issues
    if (errorMessage.includes("pose estimation") || errorMessage.includes("pose_estimation")) {
      throw new Error(
        "Model is not suitable for auto-rigging. Auto-rigging works best with:\n" +
        "• Textured humanoid (bipedal) models\n" +
        "• Models with clearly defined limbs and body structure\n" +
        "• GLB format with textures\n\n" +
        "Not suitable for:\n" +
        "• Non-humanoid assets\n" +
        "• Untextured meshes\n" +
        "• Models with unclear body structure"
      )
    } else if (errorMessage.includes("humanoid") || errorMessage.includes("limb")) {
      throw new Error("Model must be a humanoid (bipedal) character with clearly defined limbs and body structure.")
    } else if (errorMessage.includes("texture") || errorMessage.includes("textured")) {
      throw new Error("Model must be textured. Untextured meshes are not supported for auto-rigging.")
    } else if (response.status === 400) {
      throw new Error(`Invalid request: ${errorMessage}. Please ensure the model URL is accessible and the model is in GLB format with textures.`)
    } else if (response.status === 401 || response.status === 403) {
      throw new Error("Authentication failed. Please check your Meshy API key.")
    } else if (response.status === 404) {
      throw new Error("Model URL not found or inaccessible. Please ensure the URL is publicly accessible.")
    }

    throw new Error(`Meshy API error: ${errorMessage} (status: ${response.status})`)
  }

  const data = await response.json()
  
  if (!data.result) {
    throw new Error("Meshy API error: No task ID in response")
  }

  return data.result
}

/**
 * Retrieve a rigging task status
 * @param taskId - Task ID
 * @returns Rigging task object
 */
export async function getRiggingTask(taskId: string): Promise<RiggingTask> {
  const apiKey = getApiKey()

  const response = await fetch(`${MESHY_API_BASE}/openapi/v1/rigging/${taskId}`, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
    },
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: "Unknown error" }))
    throw new Error(`Meshy API error: ${errorData.message || response.statusText} (status: ${response.status})`)
  }

  return await response.json()
}

/**
 * Stream rigging task updates using Server-Sent Events
 * Note: EventSource doesn't support custom headers, so this uses polling instead
 * For SSE support, you would need a backend proxy
 * @param taskId - Task ID
 * @param onUpdate - Callback for each update
 * @param onError - Callback for errors
 * @returns Interval ID that can be cleared to stop polling
 */
export function streamRiggingTask(
  taskId: string,
  onUpdate: (task: RiggingTask) => void,
  onError?: (error: Error) => void
): number {
  // Use polling instead of SSE since EventSource doesn't support custom headers
  const pollInterval = setInterval(async () => {
    try {
      const task = await getRiggingTask(taskId)
      onUpdate(task)

      // Stop polling when task is finished
      if (["SUCCEEDED", "FAILED", "CANCELED"].includes(task.status)) {
        clearInterval(pollInterval)
      }
    } catch (error) {
      console.error("Error polling rigging task:", error)
      if (onError) {
        onError(error instanceof Error ? error : new Error("Failed to poll rigging task"))
      }
      clearInterval(pollInterval)
    }
  }, 3000) // Poll every 3 seconds

  return pollInterval
}

/**
 * Delete a rigging task
 * @param taskId - Task ID
 */
export async function deleteRiggingTask(taskId: string): Promise<void> {
  const apiKey = getApiKey()

  const response = await fetch(`${MESHY_API_BASE}/openapi/v1/rigging/${taskId}`, {
    method: "DELETE",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
    },
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: "Unknown error" }))
    throw new Error(`Meshy API error: ${errorData.message || response.statusText} (status: ${response.status})`)
  }
}

