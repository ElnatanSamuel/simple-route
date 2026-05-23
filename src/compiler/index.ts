/**
 * ============================================================================
 * SIROU - Compiler Orchestrator
 * ============================================================================
 *
 * The main compiler entry point that coordinates all code generation phases.
 * Called by the CLI after schema validation and target detection.
 *
 * Compilation phases:
 * 1. Validate the route schema
 * 2. Detect the target environment
 * 3. Generate the static component registry (.sirou/registry.js)
 * 4. If Expo with app/ directory: generate Expo Router pass-through files
 * 5. Report compilation results
 */

import * as fs from 'fs';
import * as path from 'path';
import type { CompilerOptions, CompilerResult, RouteSchema } from '../types';
import { parseAndValidateSchema } from '../schema-validator';
import { detectTargetEnvironment } from './target-detector';
import { generateRegistry } from './registry-generator';
import { generateExpoFiles, cleanGeneratedExpoFiles } from './expo-generator';
import { removeDirectorySync, ensureDirectorySync } from './file-writer';

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

interface Logger {
  info: (msg: string) => void;
  success: (msg: string) => void;
  warn: (msg: string) => void;
  error: (msg: string) => void;
}

function createLogger(verbose: boolean): Logger {
  return {
    info: (msg: string) => { if (verbose) console.log(`  ℹ ${msg}`); },
    success: (msg: string) => console.log(`  ✓ ${msg}`),
    warn: (msg: string) => console.log(`  ⚠ ${msg}`),
    error: (msg: string) => console.error(`  ✗ ${msg}`),
  };
}

// ---------------------------------------------------------------------------
// Schema Loading
// ---------------------------------------------------------------------------

/**
 * Loads and validates the route schema from disk.
 * The schema file path is resolved relative to the project root.
 */
function loadSchema(schemaPath: string, projectRoot: string): RouteSchema {
  const absolutePath = path.isAbsolute(schemaPath)
    ? schemaPath
    : path.resolve(projectRoot, schemaPath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Schema file not found: ${absolutePath}`);
  }

  const raw = fs.readFileSync(absolutePath, 'utf-8');
  return parseAndValidateSchema(raw);
}

// ---------------------------------------------------------------------------
// Compilation Pipeline
// ---------------------------------------------------------------------------

/**
 * Executes the full compilation pipeline.
 *
 * @param options - Compiler configuration
 * @returns Compilation result with generated file list and metadata
 */
export function compile(options: CompilerOptions): CompilerResult {
  const { schemaPath, projectRoot, outputDir, clean, verbose } = options;
  const log = createLogger(verbose);
  const allGeneratedFiles: string[] = [];

  console.log('\n🔧 Sirou Compiler v1.0.0\n');

  /* --- Phase 0: Clean previous output if requested --- */
  if (clean) {
    log.info('Cleaning previous build output...');
    removeDirectorySync(outputDir);
    log.success('Cleaned .sirou/ directory');
  }

  /* --- Phase 1: Load and validate schema --- */
  log.info(`Loading schema from ${schemaPath}...`);
  const schema = loadSchema(schemaPath, projectRoot);
  log.success(`Schema validated: ${schema.length} route(s) defined`);

  /* --- Phase 2: Detect target environment --- */
  log.info('Detecting target environment...');
  const target = detectTargetEnvironment(projectRoot);

  const envFlags: string[] = [];
  if (target.isExpo) envFlags.push('Expo');
  if (target.isReactNativeCLI) envFlags.push('React Native CLI');
  if (target.isNextJS) envFlags.push('Next.js');
  if (target.isReactSPA) envFlags.push('React SPA');
  if (envFlags.length === 0) envFlags.push('Generic (no framework detected)');

  log.success(`Target environment: ${envFlags.join(' + ')}`);

  /* --- Phase 3: Generate static registry --- */
  log.info('Generating static component registry...');
  ensureDirectorySync(outputDir);

  const registryFiles = generateRegistry(schema, projectRoot, outputDir);
  allGeneratedFiles.push(...registryFiles);
  log.success(`Generated registry: ${registryFiles.length} file(s)`);

  /* --- Phase 4: Expo Router file generation (conditional) --- */
  if (target.isExpo && target.hasAppDirectory) {
    const appDir = path.join(projectRoot, 'app');
    log.info('Expo app/ directory detected — generating route files...');

    /* Clean stale generated files first */
    const cleanedCount = cleanGeneratedExpoFiles(appDir);
    if (cleanedCount > 0) {
      log.info(`Cleaned ${cleanedCount} stale .generated.tsx file(s)`);
    }

    /* Generate new pass-through files */
    const expoFiles = generateExpoFiles(schema, projectRoot, appDir);
    allGeneratedFiles.push(...expoFiles);
    log.success(`Generated ${expoFiles.length} Expo Router file(s)`);

    /* Remind about .gitignore */
    log.warn('Remember to add "app/*.generated.tsx" to your .gitignore');
  }

  /* --- Phase 5: Generate .gitignore for .sirou/ --- */
  const gitignorePath = path.join(outputDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, '# Auto-generated by Sirou compiler\n*\n', 'utf-8');
    log.info('Created .sirou/.gitignore');
  }

  /* --- Report results --- */
  const result: CompilerResult = {
    generatedFiles: allGeneratedFiles,
    targetEnvironment: target,
    routeCount: schema.length,
    timestamp: Date.now(),
  };

  console.log('\n✅ Compilation complete!');
  console.log(`   Routes: ${result.routeCount}`);
  console.log(`   Files generated: ${result.generatedFiles.length}`);
  console.log(`   Output: ${outputDir}\n`);

  return result;
}
