/** Path arithmetic for the page's breadcrumb and folder chips; pure and testable. */
import type { ScopeSummary } from '../remote.js'
import {
  isAbsolutePath,
  isRootPath,
  isUnderPath,
  normalizePath,
  pathRoot,
  pathSegments,
  pathSeparator,
} from '../paths.js'

/** Whether entries stored at `scope` are at or below `prefix`. */
export function isUnder(scope: string, prefix: string): boolean {
  return isUnderPath(scope, prefix)
}

/** The first folder below `prefix` on the way to `scope`. */
function childOf(prefix: string, scope: string): string {
  if (prefix === '/') {
    // The page's virtual root: a Windows scope's first child is its drive root
    // (or UNC share root, which has no trailing separator).
    const root = pathRoot(scope)
    if (root !== '/') return normalizePath(root)
    const segment = scope.slice(1).split('/')[0] ?? ''
    return segment === '' ? '/' : `/${segment}`
  }
  // Split on the family's own separator: `\` is an ordinary character in a
  // POSIX folder name.
  const base = normalizePath(prefix)
  const separator = pathSeparator(base)
  let rest = normalizePath(scope).slice(base.length)
  if (rest.startsWith(separator)) rest = rest.slice(1)
  const segment = rest.split(separator)[0] ?? ''
  if (segment === '') return ''
  return base.endsWith(separator) ? `${base}${segment}` : `${base}${separator}${segment}`
}

/** The immediate child folders of `prefix`, with the entry counts of their whole subtree. */
export function childrenOf(scopes: readonly ScopeSummary[], prefix: string): ScopeSummary[] {
  const children = new Map<string, { lore: number; memory: number }>()
  const base = normalizePath(prefix)
  for (const scope of scopes) {
    if (!isUnderPath(scope.path, prefix)) continue
    const path = childOf(prefix, scope.path)
    if (path === '' || path === base) continue
    const current = children.get(path) ?? { lore: 0, memory: 0 }
    children.set(path, { lore: current.lore + scope.lore, memory: current.memory + scope.memory })
  }
  return [...children.entries()]
    .map(([path, counts]) => ({ path, ...counts }))
    .sort((left, right) => left.path.localeCompare(right.path))
}

/** One crumb per path segment, each with its cumulative absolute path. */
export function crumbsOf(prefix: string): { label: string; path: string }[] {
  const normalized = normalizePath(prefix)
  if (normalized === '/') return []
  const root = pathRoot(normalized)
  if (root === '') return []
  const separator = pathSeparator(normalized)
  const crumbs: { label: string; path: string }[] = []
  let path = root === '/' ? '' : normalizePath(root)
  // A Windows path has a root crumb of its own (`C:`, or a share name), because
  // the virtual "All scopes" root above it is not a folder.
  if (root !== '/') crumbs.push({ label: path.replace(/[\\/]+$/, ''), path })
  for (const segment of pathSegments(normalized)) {
    if (segment === '') continue
    path = path === '' ? `/${segment}` : path.endsWith(separator) ? `${path}${segment}` : `${path}${separator}${segment}`
    crumbs.push({ label: segment, path })
  }
  return crumbs
}

/** The counts at and below `prefix`. */
export function totalsOf(scopes: readonly ScopeSummary[], prefix: string): { lore: number; memory: number } {
  let lore = 0
  let memory = 0
  for (const scope of scopes) {
    if (!isUnderPath(scope.path, prefix)) continue
    lore += scope.lore
    memory += scope.memory
  }
  return { lore, memory }
}

/** An absolute path with any trailing separators removed. */
export function normalizeScope(value: string): string {
  return normalizePath(value.trim())
}

/** Whether `value` names one concrete folder: absolute, normalised, and not a root. */
export function isScopePath(value: string): boolean {
  if (/[\u0000-\u001f\u007f]/.test(value)) return false
  const scope = normalizeScope(value)
  if (!isAbsolutePath(scope) || isRootPath(scope)) return false
  const segments = pathSegments(scope)
  return segments.length > 0 && segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

/**
 * The last path component, for a compact folder chip. A root is labelled as
 * its breadcrumb is: `/`, `C:`, or `\\server\share`.
 */
export function lastSegment(path: string): string {
  const normalized = normalizePath(path)
  if (normalized === '/') return '/'
  if (isRootPath(normalized)) return normalized.replace(/\\$/, '')
  const cut = normalized.lastIndexOf(pathSeparator(normalized))
  return cut < 0 ? normalized : normalized.slice(cut + 1)
}
