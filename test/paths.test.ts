import { describe, expect, it } from 'vitest'

import {
  isAbsolutePath,
  isRootPath,
  isUnderPath,
  isWindowsPath,
  normalizePath,
  parentPath,
  pathRoot,
  pathSegments,
  pathSeparator,
} from '../src/paths.js'
import { canonicalWorkspace, isVisible, visibleScopes } from '../src/scope.js'
import { tempDir } from './helpers.js'

describe('POSIX path arithmetic', () => {
  it('finds roots, parents, separators, and segments', () => {
    expect(isWindowsPath('/work/acme')).toBe(false)
    expect(pathRoot('/work/acme')).toBe('/')
    expect(pathRoot('work')).toBe('')
    expect(isAbsolutePath('/work')).toBe(true)
    expect(isAbsolutePath('work')).toBe(false)
    expect(pathSeparator('/work')).toBe('/')
    expect(normalizePath('/work/acme/')).toBe('/work/acme')
    expect(normalizePath('/')).toBe('/')
    expect(normalizePath('')).toBe('')
    expect(isRootPath('/')).toBe(true)
    expect(isRootPath('/work')).toBe(false)
    expect(parentPath('/work/acme')).toBe('/work')
    expect(parentPath('/work')).toBe('/')
    expect(parentPath('/')).toBe('/')
    expect(pathSegments('/work/acme')).toEqual(['work', 'acme'])
    expect(isUnderPath('/work/acme', '/work')).toBe(true)
    expect(isUnderPath('/work/acme/deep', '/work')).toBe(true)
    expect(isUnderPath('/work/acme-other', '/work/acme')).toBe(false)
    expect(isUnderPath('/work', '/work/acme')).toBe(false)
    expect(isUnderPath('/work', '/')).toBe(true)
  })

  it('treats a backslash as an ordinary character in a POSIX folder name', () => {
    expect(isWindowsPath('/work/a\\b')).toBe(false)
    expect(pathSegments('/work/a\\b')).toEqual(['work', 'a\\b'])
    expect(parentPath('/work/a\\b')).toBe('/work')
    expect(normalizePath('/work/a\\')).toBe('/work/a\\')
    expect(isUnderPath('/work/a\\b', '/work/a')).toBe(false)
    expect(isUnderPath('/work/a\\b', '/work')).toBe(true)
    expect(visibleScopes('/work/a\\b')).toEqual(['/work/a\\b', '/work', '/'])
  })
})

describe('Windows path arithmetic', () => {
  it('finds drive roots, parents, separators, and segments', () => {
    expect(isWindowsPath('C:\\work\\acme')).toBe(true)
    expect(isWindowsPath('C:/work/acme')).toBe(true)
    expect(pathRoot('C:\\work\\acme')).toBe('C:\\')
    expect(pathRoot('c:/work/acme')).toBe('c:\\')
    expect(pathRoot('C:work')).toBe('')
    expect(isAbsolutePath('C:\\work')).toBe(true)
    expect(isAbsolutePath('C:work')).toBe(false)
    expect(pathSeparator('C:\\work')).toBe('\\')
    expect(normalizePath('C:/work/acme/')).toBe('C:\\work\\acme')
    expect(normalizePath('C:\\')).toBe('C:\\')
    expect(isRootPath('C:\\')).toBe(true)
    expect(isRootPath('C:/')).toBe(true)
    expect(isRootPath('C:\\work')).toBe(false)
    expect(parentPath('C:\\work\\acme')).toBe('C:\\work')
    expect(parentPath('C:\\work')).toBe('C:\\')
    expect(parentPath('C:\\')).toBe('C:\\')
    expect(pathSegments('C:\\work\\acme')).toEqual(['work', 'acme'])
    expect(isUnderPath('C:\\work\\acme', 'C:\\work')).toBe(true)
    expect(isUnderPath('C:\\work-acme', 'C:\\work')).toBe(false)
    expect(isUnderPath('C:\\work', 'C:\\')).toBe(true)
    expect(isUnderPath('D:\\work', 'C:\\')).toBe(false)
    expect(isUnderPath('C:\\work', '/')).toBe(true)
  })

  it('keeps a drive root when trailing separators repeat', () => {
    expect(normalizePath('C:\\\\')).toBe('C:\\')
    expect(normalizePath('C://')).toBe('C:\\')
    expect(normalizePath('C:\\work\\\\')).toBe('C:\\work')
    expect(isRootPath('C:\\\\')).toBe(true)
    expect(pathSegments('C:\\\\')).toEqual([])
  })

  it('handles UNC shares', () => {
    const share = '\\\\server\\share'
    expect(isWindowsPath(`${share}\\folder`)).toBe(true)
    expect(pathRoot(`${share}\\folder`)).toBe(`${share}\\`)
    expect(isAbsolutePath(share)).toBe(true)
    expect(isRootPath(share)).toBe(true)
    expect(isRootPath(`${share}\\`)).toBe(true)
    expect(parentPath(`${share}\\folder`)).toBe(share)
    expect(pathSegments(`${share}\\folder`)).toEqual(['folder'])
    expect(isUnderPath(`${share}\\folder\\deep`, share)).toBe(true)
    expect(isUnderPath(`${share}-other`, share)).toBe(false)
    expect(visibleScopes(`${share}\\folder`)).toEqual([`${share}\\folder`, share])
    // `resolve` gives a share root a trailing separator; it normalises away.
    expect(normalizePath(`${share}\\`)).toBe(share)
    expect(visibleScopes(`${share}\\`)).toEqual([share])
  })

  it('refuses malformed shares and device paths as absolute paths', () => {
    for (const path of ['\\\\server', '\\\\server\\', '\\\\server\\\\share', '\\\\\\server\\share', '\\\\?\\C:\\work', '\\\\.\\pipe\\x']) {
      expect(pathRoot(path)).toBe('')
      expect(isAbsolutePath(path)).toBe(false)
    }
  })
})

describe('scope visibility on both path families', () => {
  it('walks POSIX parents up to the root', () => {
    expect(visibleScopes('/work/acme')).toEqual(['/work/acme', '/work', '/'])
    expect(visibleScopes('/')).toEqual(['/'])
    expect(isVisible('/', '/work/acme')).toBe(true)
  })

  it('walks Windows parents up to the drive root', () => {
    expect(visibleScopes('C:\\work\\acme')).toEqual(['C:\\work\\acme', 'C:\\work', 'C:\\'])
    expect(visibleScopes('C:\\')).toEqual(['C:\\'])
    expect(isVisible('C:\\', 'C:\\work\\acme')).toBe(true)
    expect(isVisible('C:\\work', 'C:\\work-acme')).toBe(false)
    expect(isVisible('C:\\work\\acme', 'C:\\work')).toBe(false)
    // A drive root scope does not cover another drive.
    expect(isVisible('C:\\', 'D:\\work')).toBe(false)
  })

  it('recognises a folder through a differently cased path on Windows', async () => {
    if (process.platform !== 'win32') return
    const folder = tempDir()
    const canonical = await canonicalWorkspace(folder)
    expect(await canonicalWorkspace(folder.toLowerCase())).toBe(canonical)
    expect(await canonicalWorkspace(folder.toUpperCase())).toBe(canonical)
  })
})
