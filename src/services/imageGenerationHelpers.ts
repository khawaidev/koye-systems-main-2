// Helper functions for the new image generation flow

import { generateImageWithBanana } from "./banana"
import { generateImage as generateImageClipDrop } from "./clipdrop"
import { generateImageWithLightX } from "./lightx"
import { generateImageWithPixazo } from "./pixazo"

export type ImageModel = "koye-2dv1" | "koye-2dv2" | "koye-2dv1.5" | "koye-2dv2.5"

/**
 * Generate a single image using the specified model
 * 
 * Model hierarchy:
 * - koye-2dv1: ClipDrop API (basic, fast)
 * - koye-2dv1.5: Pixazo API (better quality, custom dimensions)
 * - koye-2dv2: Banana API (high quality)
 * - koye-2dv2.5: LightX API (enhanced prompts, multiple resolutions)
 */
export async function generateImageWithModel(
  prompt: string,
  model: ImageModel
): Promise<string> {
  if (model === "koye-2dv1") {
    return await generateImageClipDrop(prompt)
  } else if (model === "koye-2dv2") {
    try {
      // koye-2dv2 (Banana API)
      const result = await generateImageWithBanana({
        prompt,
        numImages: 1,
        model: "koye2dv2"
      })
      return Array.isArray(result) ? result[0] : result
    } catch (error) {
      console.error(`${model} failed, falling back to koye-2dv1.5`, error)

      // Dispatch event for UI to show warning
      const event = new CustomEvent('model-fallback-error', {
        detail: {
          model,
          error: error instanceof Error ? error.message : String(error)
        }
      })
      window.dispatchEvent(event)

      return await generateImageWithPixazo(prompt)
    }
  } else if (model === "koye-2dv1.5") {
    try {
      // koye-2dv1.5 (Pixazo API with seedream model)
      return await generateImageWithPixazo(prompt, {
        model: "seedream-3-0-t2i-250415",
        size: "1024x1024",
        guidance_scale: 2.5,
        watermark: true,
      })
    } catch (error) {
      console.error(`${model} failed, falling back to koye-2dv1`, error)

      // Dispatch event for UI to show warning
      const event = new CustomEvent('model-fallback-error', {
        detail: {
          model,
          error: error instanceof Error ? error.message : String(error)
        }
      })
      window.dispatchEvent(event)

      return await generateImageClipDrop(prompt)
    }
  } else if (model === "koye-2dv2.5") {
    try {
      // koye-2dv2.5 (LightX API with enhanced prompts)
      return await generateImageWithLightX(prompt, {
        resolution: "2:3", // Portrait for character images
        enhancePrompt: true, // Enable AI prompt enhancement
      })
    } catch (error) {
      console.error(`${model} failed, falling back to koye-2dv1.5`, error)

      // Dispatch event for UI to show warning
      const event = new CustomEvent('model-fallback-error', {
        detail: {
          model,
          error: error instanceof Error ? error.message : String(error)
        }
      })
      window.dispatchEvent(event)

      // Fallback to Pixazo
      return await generateImageWithPixazo(prompt)
    }
  }
  return await generateImageClipDrop(prompt)
}

/**
 * Generate multiple images (2-5) with slightly different prompts for 2D sample selection
 */
export async function generateSampleImages(
  basePrompt: string,
  count: number, // 2-5
  model: ImageModel
): Promise<Array<{ id: number; url: string; prompt: string }>> {
  const variations = [
    "",
    ", detailed, high quality",
    ", clean art style, professional",
    ", vibrant colors, polished",
    ", refined, studio quality"
  ]

  const results: Array<{ id: number; url: string; prompt: string }> = []

  for (let i = 0; i < count; i++) {
    const variation = variations[i] || ""
    const prompt = basePrompt + variation
    const url = await generateImageWithModel(prompt, model)
    results.push({
      id: i + 1,
      url,
      prompt
    })

    // Add delay between generations to avoid rate limits
    if (i < count - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }

  return results
}

/**
 * Generate sprites for animation (5, 11, 22, or 44 sprites)
 * Uses the selected sample image prompt and modifies it for each frame
 */
export async function generateSprites(
  basePrompt: string,
  animationDescription: string,
  spriteCount: number, // 5, 11, 22, or 44
  model: ImageModel
): Promise<Array<{ id: number; url: string; prompt: string }>> {
  const results: Array<{ id: number; url: string; prompt: string }> = []

  for (let i = 0; i < spriteCount; i++) {
    // Calculate progress through animation (0 to 1)
    const progress = i / (spriteCount - 1)

    // Modify prompt for this frame
    const framePrompt = `${basePrompt}, ${animationDescription}, frame ${i + 1} of ${spriteCount}, animation progress ${Math.round(progress * 100)}%`

    const url = await generateImageWithModel(framePrompt, model)
    results.push({
      id: i + 1,
      url,
      prompt: framePrompt
    })

    // Add delay between generations
    if (i < spriteCount - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }

  return results
}

/**
 * Generate 1-4 images for 3D game (orthographic views)
 * For 1 image: front view only
 * For 2 images: front and back
 * For 3 images: front, left, right
 * For 4 images: front, left, right, back
 */
export async function generate3DViews(
  prompt: string,
  count: number, // 1-4
  model: ImageModel
): Promise<Record<string, string>> {
  const views: Array<{ view: string; prompt: string }> = []

  // Enhanced prompts to ensure full body is visible with proper framing
  // Added explicit full-body requirements and proper spacing from edges
  // Using taller aspect ratio (1024x1536) to prevent feet/legs from being cut off
  const fullBodySuffix = ", full body visible from head to feet, entire body in frame, character centered with margin around edges, no cropping, complete figure shown, feet visible, legs fully visible, full-length portrait, wide shot showing complete character"

  if (count >= 1) {
    views.push({ view: "front", prompt: `${prompt}, front view, T-pose, strict T-pose, arms extended horizontally, legs straight, orthographic projection, character sheet, clean white background, technical drawing style${fullBodySuffix}` })
  }
  if (count >= 2) {
    views.push({ view: "back", prompt: `${prompt}, back view, orthographic, character sheet, clean white background${fullBodySuffix}` })
  }
  if (count >= 3) {
    views.push({ view: "left", prompt: `${prompt}, left side view, orthographic, character sheet, clean white background${fullBodySuffix}` })
  }
  if (count >= 4) {
    views.push({ view: "right", prompt: `${prompt}, right side view, orthographic, character sheet, clean white background${fullBodySuffix}` })
  }

  const results: Record<string, string> = {}

  for (let i = 0; i < views.length; i++) {
    const { view, prompt: viewPrompt } = views[i]
    const validatedPrompt = viewPrompt.length > 5000 ? viewPrompt.substring(0, 5000).trim() : viewPrompt

    // Use taller aspect ratio for full-body character images
    // This prevents cutting off feet/legs which is critical for 3D model generation
    if (model === "koye-2dv1.5") {
      // Pixazo supports custom dimensions - use 1024x1536 for better full-body framing
      const { generateImageWithPixazo } = await import("./pixazo")
      results[view] = await generateImageWithPixazo(validatedPrompt, {
        model: "seedream-3-0-t2i-250415",
        size: "1024x1536", // Taller aspect ratio for full body
        guidance_scale: 2.5,
        watermark: true,
      })
    } else if (model === "koye-2dv2.5") {
      // LightX supports multiple resolutions - use 2:3 portrait for full-body characters
      const { generateImageWithLightX } = await import("./lightx")
      results[view] = await generateImageWithLightX(validatedPrompt, {
        resolution: "2:3", // Portrait (341 × 512) for full-body characters
        enhancePrompt: true,
      })
    } else {
      // For other models, use default (ClipDrop doesn't support custom dimensions)
      // Note: ClipDrop may still crop - recommend switching to koye-2dv1.5 or koye-2dv2.5 for 3D views
      results[view] = await generateImageWithModel(validatedPrompt, model)
    }

    // Add delay between generations
    if (i < views.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }

  return results
}

