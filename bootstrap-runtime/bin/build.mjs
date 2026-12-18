#!/usr/bin/env node
/**
 * gen/**.ts → dist/**.js (+ .d.ts).
 *
 * Um arquivo de saída por módulo, sem bundle: cada componente importa só o que usa, e
 * `#bootswatch-names`, `@floating-ui/dom` e `vanilla-calendar-pro` ficam como imports
 * para o bundler ou o import map de quem usa resolver.
 */

import { execFileSync } from 'node:child_process'
import { copyFileSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { build } from 'esbuild'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GEN = path.join(ROOT, 'gen')
const DIST = path.join(ROOT, 'dist')
const require = createRequire(import.meta.url)

const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
	)

rmSync(DIST, { recursive: true, force: true })

const entryPoints = walk(GEN).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'))
await build({
	entryPoints,
	outdir: DIST,
	outbase: GEN,
	bundle: false,
	format: 'esm',
	target: 'es2022',
	platform: 'browser',
	logLevel: 'warning',
})

execFileSync(
	process.execPath,
	[require.resolve('typescript/bin/tsc'), '-p', path.join(ROOT, 'tsconfig.json')],
	{
		stdio: 'inherit',
	},
)
copyFileSync(path.join(GEN, 'bootswatch-names.d.ts'), path.join(DIST, 'bootswatch-names.d.ts'))
copyFileSync(path.join(GEN, 'runtime', 'dom.d.ts'), path.join(DIST, 'runtime', 'dom.d.ts'))

console.log(`dist/: ${entryPoints.length} módulos`)
