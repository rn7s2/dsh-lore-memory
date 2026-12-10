/**
 * Path arithmetic for the two path families this plugin meets: POSIX paths
 * (`/work/acme`) and Windows paths (drive letters such as `C:\work\acme` and
 * UNC shares such as `\\server\share\acme`).
 *
 * The functions are pure string handling, with no `node:path` import, so the
 * Host, the Remote codec, and the browser bundle share one model. The path
 * family is decided per string, not from the running platform: the tests call
 * them with both families on every platform.
 */

const WINDOWS_DRIVE = /^[A-Za-z]:[\\/]/

/** Whether `path` is written in Windows syntax (drive letter or UNC share). */
export function isWindowsPath(path: string): boolean {
  return WINDOWS_DRIVE.test(path) || path.startsWith('\\\\')
}

/**
 * The root of an absolute path: `/` for POSIX, `C:\` for a drive, and
 * `\\server\share\` for a UNC path. Empty when `path` is relative.
 */
export function pathRoot(path: string): string {
  if (WINDOWS_DRIVE.test(path)) return `${path.slice(0, 2)}\\`
  if (path.startsWith('\\\\')) {
    const parts = path.slice(2).split(/[\\/]+/).filter((part) => part !== '')
    // `\\server` alone is not an absolute path: a share is required.
    return parts.length >= 2 ? `\\\\${parts[0]}\\${parts[1]}\\` : ''
  }
  return path.startsWith('/') ? '/' : ''
}

/** The separator a path of this family uses. */
export function pathSeparator(path: string): '/' | '\\' {
  return isWindowsPath(path) ? '\\' : '/'
}

/**
 * A path with trailing separators removed and, for a Windows path, one
 * separator style (backslash). Duplicate inner separators are kept, so callers
 * can still reject them.
 */
export function normalizePath(path: string): string {
  if (!isWindowsPath(path)) {
    const trimmed = path.replace(/\/+$/, '')
    return trimmed === '' ? pathRoot(path) : trimmed
  }
  const unified = path.replace(/\//g, '\\')
  const root = pathRoot(unified)
  if (root === '' || unified.length <= root.length) {
    // A UNC share root has no trailing separator; a drive root (`C:\`) keeps it.
    return root.startsWith('\\\\') && unified === root ? root.slice(0, -1) : unified
  }
  return unified.replace(/\\+$/, '')
}

/** Whether `path` is absolute in its own family. */
export function isAbsolutePath(path: string): boolean {
  return pathRoot(path) !== ''
}

/** Whether `path` names a filesystem root (`/`, `C:\`, or a UNC share root). */
export function isRootPath(path: string): boolean {
  const root = pathRoot(path)
  if (root === '') return false
  const normalized = normalizePath(path)
  return normalized === root || `${normalized}${pathSeparator(path)}` === root
}

/** The segments below the root, with empty segments kept so callers can reject them. */
export function pathSegments(path: string): string[] {
  const normalized = normalizePath(path)
  const root = pathRoot(normalized)
  if (root === '') return normalized === '' ? [] : normalized.split(/[\\/]/)
  const rest = normalized.slice(root.length)
  return rest === '' ? [] : rest.split(/[\\/]/)
}

/** The parent folder, or the path itself when it is a root. */
export function parentPath(path: string): string {
  const normalized = normalizePath(path)
  if (isRootPath(normalized)) return normalized
  const root = pathRoot(normalized)
  if (root === '') return normalized
  for (let index = normalized.length - 1; index >= root.length; index -= 1) {
    const character = normalized[index]
    if (character === '/' || character === '\\') return normalized.slice(0, index)
  }
  // A UNC share root keeps its canonical form: no trailing separator.
  return normalizePath(root)
}

/**
 * Whether `scope` is `prefix` or sits below it. `/` is the page's virtual root
 * and covers every absolute scope, on every path family: on Windows it is not
 * the root of the current drive, which is `C:\`.
 */
export function isUnderPath(scope: string, prefix: string): boolean {
  if (prefix === '/') return true
  const base = normalizePath(prefix)
  if (!isAbsolutePath(base)) return false
  const target = normalizePath(scope)
  if (target === base) return true
  if (isRootPath(base)) return target.startsWith(pathRoot(base))
  return target.startsWith(`${base}${pathSeparator(base)}`)
}
