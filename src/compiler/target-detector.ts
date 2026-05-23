/**
 * ============================================================================
 * SIROU - Target Environment Detector
 * ============================================================================
 *
 * Scans the user's project root to determine which framework(s) are in use.
 * Detection is based on file system markers and package.json dependency analysis.
 * The result drives which code generation paths the compiler activates.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { TargetEnvironment } from '../types';

// ---------------------------------------------------------------------------
// Dependency Scanner
// ---------------------------------------------------------------------------

interface PackageJsonShape {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
}

/**
 * Reads and parses the project's package.json.
 * Returns null if the file doesn't exist or can't be parsed.
 */
function readPackageJson(projectRoot: string): PackageJsonShape | null {
  const pkgPath = path.join(projectRoot, 'package.json');

  if (!fs.existsSync(pkgPath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(pkgPath, 'utf-8');
    return JSON.parse(raw) as PackageJsonShape;
  } catch {
    return null;
  }
}

/**
 * Checks if a given dependency name exists in either dependencies
 * or devDependencies of the parsed package.json.
 */
function hasDependency(pkg: PackageJsonShape, name: string): boolean {
  const inDeps = pkg.dependencies !== undefined && name in pkg.dependencies;
  const inDevDeps = pkg.devDependencies !== undefined && name in pkg.devDependencies;
  return inDeps || inDevDeps;
}

// ---------------------------------------------------------------------------
// File System Markers
// ---------------------------------------------------------------------------

/**
 * Checks for the presence of an app.json file (Expo marker).
 */
function hasAppJson(projectRoot: string): boolean {
  return fs.existsSync(path.join(projectRoot, 'app.json'));
}

/**
 * Checks for the presence of an app/ directory (Expo Router / Next.js App Router).
 */
function hasAppDirectory(projectRoot: string): boolean {
  const appDir = path.join(projectRoot, 'app');
  return fs.existsSync(appDir) && fs.statSync(appDir).isDirectory();
}

/**
 * Checks for a next.config file (any extension).
 */
function hasNextConfig(projectRoot: string): boolean {
  const extensions = ['.js', '.mjs', '.ts', '.cjs'];
  return extensions.some((ext) =>
    fs.existsSync(path.join(projectRoot, `next.config${ext}`))
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Detects the target environment by scanning the project root.
 *
 * Detection priority (environments are not mutually exclusive):
 * 1. Expo — app.json exists AND expo dependency is present
 * 2. React Native CLI — react-native dependency without expo
 * 3. Next.js — next dependency or next.config.* file exists
 * 4. React SPA — react-router-dom dependency (fallback)
 *
 * Multiple flags can be true simultaneously (e.g., a monorepo).
 */
export function detectTargetEnvironment(projectRoot: string): TargetEnvironment {
  const pkg = readPackageJson(projectRoot);
  const appDirExists = hasAppDirectory(projectRoot);

  let isExpo = false;
  let isReactNativeCLI = false;
  let isNextJS = false;
  let isReactSPA = false;

  if (pkg !== null) {
    /* Expo detection: requires both app.json and the expo package */
    isExpo = hasAppJson(projectRoot) && hasDependency(pkg, 'expo');

    /**
     * React Native CLI detection: has react-native but NOT expo.
     * This distinguishes bare RN projects from Expo-managed ones.
     */
    isReactNativeCLI = hasDependency(pkg, 'react-native') && !isExpo;

    /* Next.js detection: dependency or config file */
    isNextJS = hasDependency(pkg, 'next') || hasNextConfig(projectRoot);

    /**
     * React SPA detection: react-router-dom present.
     * This is the broadest fallback — most React SPAs use react-router.
     */
    isReactSPA = hasDependency(pkg, 'react-router-dom');
  }

  return {
    isExpo,
    isReactNativeCLI,
    isNextJS,
    isReactSPA,
    hasAppDirectory: appDirExists,
    projectRoot,
  };
}
