/**
 * Scopes: every entry belongs to the workspace folder it was written in.
 *
 * A workspace sees its own scope and every ancestor folder's scope, matched on
 * whole path components and compared exactly (case-sensitively). The path
 * family is taken from the path itself, so POSIX and Windows paths behave the
 * same way on every platform.
 */
import { realpath } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'

import { isUnderPath, normalizePath, parentPath } from './paths.js'

/**
 * The scopes visible from `workspace`, nearest first: the workspace itself,
 * then each parent folder up to the filesystem root.
 */
export function visibleScopes(workspace: string): string[] {
  const scopes: string[] = []
  let current = normalizePath(workspace)
  while (true) {
    scopes.push(current)
    const parent = parentPath(current)
    if (parent === current) break
    current = parent
  }
  return scopes
}

/** Whether entries in `scope` are visible from `workspace`. */
export function isVisible(scope: string, workspace: string): boolean {
  return isUnderPath(workspace, scope)
}

/**
 * Canonical identity of a workspace folder: absolute, normalized, symlinks
 * resolved. A folder that no longer exists keeps its normalized path.
 *
 * On Windows, the native `realpath` also restores the on-disk casing of every
 * component, so two spellings of one folder are the same scope.
 */
export async function canonicalWorkspace(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new Error(`workspace path must be absolute: ${path}`)
  // `normalizePath` keeps one form for every root: `resolve` gives a UNC share
  // root a trailing separator that `realpath` drops.
  const normalized = normalizePath(resolve(path))
  try {
    return normalizePath(await realpath(normalized))
  } catch {
    return normalized
  }
}
