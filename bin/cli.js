#!/usr/bin/env node

/**
 * ============================================================================
 * SIROU - AOT CLI Entry Point
 * ============================================================================
 *
 * Production-grade CLI executable invoked via `npx sirou`.
 * Parses command-line arguments, validates inputs, and delegates
 * to the compiler orchestrator.
 *
 * Usage:
 *   npx sirou                     # Compile with defaults
 *   npx sirou --schema ./routes.json  # Custom schema path
 *   npx sirou --clean             # Clean and rebuild
 *   npx sirou --verbose           # Enable detailed logging
 *   npx sirou --help              # Show help
 */

const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------------------
// Argument Parsing
// ---------------------------------------------------------------------------

/**
 * Parses CLI arguments into a structured options object.
 * Supports both --key=value and --key value formats.
 * No external dependencies — pure Node.js argument processing.
 */
function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {
    schema: 'routes-schema.json',
    root: process.cwd(),
    output: '.sirou',
    clean: false,
    verbose: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--clean' || arg === '-c') {
      options.clean = true;
      continue;
    }

    if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
      continue;
    }

    /* Handle --key=value format */
    if (arg.includes('=')) {
      const eqIdx = arg.indexOf('=');
      const key = arg.slice(0, eqIdx);
      const val = arg.slice(eqIdx + 1);

      if (key === '--schema' || key === '-s') {
        options.schema = val;
      } else if (key === '--root' || key === '-r') {
        options.root = val;
      } else if (key === '--output' || key === '-o') {
        options.output = val;
      }
      continue;
    }

    /* Handle --key value format (next arg is the value) */
    const nextArg = i + 1 < args.length ? args[i + 1] : undefined;

    if ((arg === '--schema' || arg === '-s') && nextArg) {
      options.schema = nextArg;
      i++;
    } else if ((arg === '--root' || arg === '-r') && nextArg) {
      options.root = nextArg;
      i++;
    } else if ((arg === '--output' || arg === '-o') && nextArg) {
      options.output = nextArg;
      i++;
    }
  }

  return options;
}

// ---------------------------------------------------------------------------
// Help Text
// ---------------------------------------------------------------------------

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    SIROU Router Compiler                     ║
║          Universal Schema-Driven Routing Engine              ║
╚══════════════════════════════════════════════════════════════╝

USAGE:
  npx sirou [options]

OPTIONS:
  -s, --schema <path>    Path to routes-schema.json (default: routes-schema.json)
  -r, --root <path>      Project root directory (default: current directory)
  -o, --output <path>    Output directory for compiled files (default: .sirou)
  -c, --clean            Clean previous output before compiling
  -v, --verbose          Enable detailed logging output
  -h, --help             Show this help message

EXAMPLES:
  npx sirou                              # Compile with defaults
  npx sirou --schema ./config/routes.json  # Custom schema location
  npx sirou --clean --verbose            # Clean rebuild with logs
  npx sirou -s routes.json -o .generated # Custom schema and output

SCHEMA FORMAT:
  The routes-schema.json file must be a JSON array of route objects:

  [
    {
      "path": "/",
      "filePath": "./src/views/Home",
      "componentKey": "Home"
    },
    {
      "path": "/user/:id",
      "filePath": "./src/views/UserProfile",
      "componentKey": "UserProfile"
    },
    {
      "path": "/admin",
      "filePath": "./src/views/Admin",
      "componentKey": "Admin",
      "requireAuth": true,
      "allowedRoles": ["admin"]
    }
  ]

GENERATED OUTPUT:
  .sirou/
    registry.js      Static import map (tree-shaking safe)
    registry.d.ts    TypeScript declarations

  For Expo projects with an app/ directory:
    app/*.generated.tsx   Expo Router pass-through files
`);
}

// ---------------------------------------------------------------------------
// Main Execution
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv);

  /* Show help and exit */
  if (options.help) {
    printHelp();
    process.exit(0);
  }

  /* Resolve absolute paths */
  const projectRoot = path.resolve(options.root);
  const schemaPath = path.isAbsolute(options.schema)
    ? options.schema
    : path.resolve(projectRoot, options.schema);
  const outputDir = path.isAbsolute(options.output)
    ? options.output
    : path.resolve(projectRoot, options.output);

  /* Verify project root exists */
  if (!fs.existsSync(projectRoot)) {
    console.error(`✗ Project root directory not found: ${projectRoot}`);
    process.exit(1);
  }

  /* Verify schema file exists */
  if (!fs.existsSync(schemaPath)) {
    console.error(`✗ Schema file not found: ${schemaPath}`);
    console.error('  Create a routes-schema.json file or specify a path with --schema');
    process.exit(1);
  }

  /**
   * Import the compiler module.
   * We use a dynamic require here because the CLI is a plain .js file
   * that runs directly in Node.js without a build step.
   * The compiler source is in TypeScript and compiled to dist/.
   */
  let compiler;
  try {
    /**
     * Try to load from the compiled dist/ first (production).
     * Fall back to direct source if available via ts-node or similar.
     */
    const distPath = path.join(__dirname, '..', 'dist', 'compiler', 'index.js');
    const srcPath = path.join(__dirname, '..', 'src', 'compiler', 'index.ts');

    if (fs.existsSync(distPath)) {
      compiler = require(distPath);
    } else if (fs.existsSync(srcPath)) {
      /**
       * Development mode: try to require TypeScript directly.
       * This works when ts-node or tsx is available.
       */
      try {
        require('ts-node/register/transpile-only');
      } catch {
        /* ts-node not available — try direct require as last resort */
      }
      compiler = require(srcPath);
    } else {
      throw new Error('Compiler module not found. Run "npm run build" first.');
    }
  } catch (err) {
    console.error('✗ Failed to load Sirou compiler:', err.message);
    console.error('  Make sure the package is built: npm run build');
    process.exit(1);
  }

  /* Execute compilation */
  try {
    const result = compiler.compile({
      schemaPath,
      projectRoot,
      outputDir,
      clean: options.clean,
      verbose: options.verbose,
    });

    /* Exit with success */
    process.exit(0);
  } catch (err) {
    console.error('\n✗ Compilation failed:\n');

    if (err.name === 'SchemaValidationError') {
      /* Pretty-print schema validation errors */
      console.error(err.message);
    } else {
      console.error(`  ${err.message}`);
      if (options.verbose && err.stack) {
        console.error('\nStack trace:');
        console.error(err.stack);
      }
    }

    process.exit(1);
  }
}

/* Run the CLI */
main().catch((err) => {
  console.error('✗ Unexpected error:', err);
  process.exit(1);
});
