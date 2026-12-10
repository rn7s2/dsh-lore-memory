/**
 * Path arithmetic for the two path families this plugin meets: POSIX paths
 * (`/work/acme`) and Windows paths (drive letters such as `C:\work\acme` and
 * UNC shares such as `\\server\share\acme`).
 *
 * The functions are pure string handling, with no `node:path` import, so the
 * Host, the Remote codec, and the browser bundle share one model. The path
 * family is decided per string, not from the running platform: the tests call
 * them with both families on every platform.
 *
 * Each family splits on its own separator only. A backslash is an ordinary
 * character in a POSIX folder name (`/work/a\b` is one folder below `/work`),
 * while a Windows path accepts either slash and is normalised to backslashes.
 */

const WINDOWS_DRIVE = /^[A-Za-z]:[\\/]/

/**
 * A UNC share root: `\\server\share`, single separators, followed by a
 * separator or the end. Device paths (`\\?\…`, `\\.\…`) are not shares.
 */
const UNC_ROOT = /^[\\/]{2}([^\\/?.][^\\/]*|\.[^\\/]+)[\\/]([^\\/]+)(?=[\\/]|$)/

/** Whether `path` is written in Windows syntax (drive letter or UNC share). */
export function isWindowsPath(path: string): boolean {
  return WINDOWS_DRIVE.test(path) || path.startsWith('\\\\')
}

/**
 * The root of an absolute path: `/` for POSIX, `C:\` for a drive, and
 * `\\server\share\` for a UNC path. Empty when `path` is relative or is not a
 * well-formed share (`\\server` alone, a doubled separator, a device path).
 */
export function pathRoot(path: string): string {
  if (WINDOWS_DRIVE.test(path)) return `${path.slice(0, 2)}\\`
  if (path.startsWith('\\\\')) {
    const match = UNC_ROOT.exec(path)
    return match === null ? '' : `\\\\${match[1]}\\${match[2]}\\`
  }
  return path.startsWith('/') ? '/' : ''
}

/** The separator a path of this family uses. */
export function pathSeparator(path: string): '/' | '\\' {
  return isWindowsPath(path) ? '\\' : '/'
}

/**
 * A path with trailing separators removed and, for a Windows path, one
 * separator style (backslash). A root keeps its canonical form: `/`, `C:\`,
 * and `\\server\share` (no trailing separator, as `realpath` returns it).
 * Duplicate inner separators are kept, so callers can still reject them.
 */
export function normalizePath(path: string): string {
  if (!isWindowsPath(path)) {
    const trimmed = path.replace(/\/+$/, '')
    return trimmed === '' ? pathRoot(path) : trimmed
  }
  const unified = path.replace(/\//g, '\\')
  const root = pathRoot(unified)
  if (root === '') return unified
  const trimmed = unified.replace(/\\+$/, '')
  if (trimmed.length >= root.length) return trimmed
  return root.startsWith('\\\\') ? root.slice(0, -1) : root
}

/** Whether `path` is absolute in its own family. */
export function isAbsolutePath(path: string): boolean {
  return pathRoot(path) !== ''
}

/** Whether `path` names a filesystem root (`/`, `C:\`, or a UNC share root). */
export function isRootPath(path: string): boolean {
  const root = pathRoot(path)
  return root !== '' && normalizePath(path) === normalizePath(root)
}

/** The segments below the root, with empty segments kept so callers can reject them. */
export function pathSegments(path: string): string[] {
  const normalized = normalizePath(path)
  const separator = pathSeparator(normalized)
  const root = pathRoot(normalized)
  if (root === '') return normalized === '' ? [] : normalized.split(separator)
  const rest = normalized.slice(Math.min(root.length, normalized.length))
  return rest === '' ? [] : rest.split(separator)
}

/** The parent folder, or the path itself when it is a root or relative. */
export function parentPath(path: string): string {
  const normalized = normalizePath(path)
  const root = pathRoot(normalized)
  if (root === '' || isRootPath(normalized)) return normalized
  const cut = normalized.lastIndexOf(pathSeparator(normalized))
  return cut < root.length ? normalizePath(root) : normalized.slice(0, cut)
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
