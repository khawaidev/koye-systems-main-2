/**
 * Project Files Service
 * Handles saving and loading project files to Supabase data databases
 * GitHub integration has been removed in favor of Supabase-only storage
 */

import { deleteProjectFileDirectly, loadProjectFiles, loadProjectSettingsFile, saveProjectFile, saveProjectFiles } from "./supabase"

// Kept for backward compatibility with existing calls, but unused
export type GitHubConnectionInput = any

export interface ProjectFilesData {
  files: Record<string, string>
  timestamp: number
  projectName: string
}

/**
 * Save project files to Supabase
 */
export async function saveProjectFilesToStorage(
  projectId: string,
  userId: string,
  projectName: string,
  files: Record<string, string>,
  _githubConnection?: GitHubConnectionInput | null
): Promise<void> {
  await saveProjectFiles(projectId, userId, files)
}

/**
 * Load project files from Supabase
 */
export async function loadProjectFilesFromStorage(
  projectId: string,
  userId: string,
  _githubConnection?: GitHubConnectionInput | null
): Promise<Record<string, string>> {
  return await loadProjectFiles(projectId, userId)
}

/**
 * Save a single project file to Supabase
 */
export async function saveSingleProjectFile(
  projectId: string,
  userId: string,
  projectName: string,
  path: string,
  content: string,
  _githubConnection?: GitHubConnectionInput | null
): Promise<void> {
  await saveProjectFile(projectId, userId, path, content)
}

/**
 * Delete a single project file from Supabase
 */
export async function deleteProjectFile(
  projectId: string,
  userId: string,
  path: string,
  _githubConnection?: GitHubConnectionInput | null
): Promise<void> {
  await deleteProjectFileDirectly(projectId, userId, path)
}

/**
 * Load project settings file from Supabase
 */
export async function loadProjectSettingsFromStorage(
  projectId: string,
  userId: string,
  _githubConnection?: GitHubConnectionInput | null
): Promise<string | null> {
  return await loadProjectSettingsFile(projectId, userId)
}

export { deleteProjectFileDirectly }

