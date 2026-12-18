/**
 * Prepara o que os testes de navegador usam, em `test/.cache/`:
 *
 *   <config>/base/all.css, themes/<tema>.css, names.json, names.js
 *                                               gerados pelo gerador do bootswatch-solid
 *   <config>/runtime.js                         dist/index.js empacotado com aqueles nomes
 *
 * Configurações:
 *   scope   `@scope`, nomes do Bootstrap            (VARIANTS.scope do gerador)
 *   hashed  classes carimbadas, classes e vars com hash   (VARIANTS.hashed)
 *   custom  `@scope` com prefixo `x-` e funções de hash próprias (classes e vars)
 *
 * O gerador vem de `BOOTSWATCH_NEXT` (padrão: ../../bootswatch-solid/next, ao lado deste
 * repositório).
 */

import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { build } from 'esbuild'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CACHE = path.join(ROOT, 'test', '.cache')
export const NEXT = path.resolve(
	process.env.BOOTSWATCH_NEXT ?? path.join(ROOT, '..', '..', 'bootswatch-solid', 'next'),
)
export const THEMES = ['bootstrap', 'darkly', 'flatly', 'litera']

/** FNV-1a em base 36: hash próprio, bem diferente do padrão do gerador. */
const fnv = (text) => {
	let h = 0x811c9dc5
	for (const ch of text) {
		h ^= ch.codePointAt(0)
		h = Math.imul(h, 0x01000193) >>> 0
	}
	return h.toString(36)
}

export async function configs() {
	const { VARIANTS } = await import(pathToFileURL(path.join(NEXT, 'bin', 'build.mjs')).href)
	return {
		scope: VARIANTS.scope,
		hashed: VARIANTS.hashed,
		custom: {
			scope: 'native',
			prefix: 'x-',
			classHash: (name, { kind }) => `${kind[0]}${fnv(name)}`,
			varPrefix: 'x-',
			varHash: (name) => `v${fnv(name)}`,
		},
	}
}

/** Plugin do esbuild: `#bootswatch-names` → o names.js da configuração. */
export const namesPlugin = (file) => ({
	name: 'bootswatch-names',
	setup(b) {
		b.onResolve({ filter: /^#bootswatch-names$/ }, () => ({ path: file }))
	},
})

export async function prepare({ log = console.log } = {}) {
	if (!existsSync(path.join(NEXT, 'src', 'index.mjs')))
		throw new Error(
			`gerador do bootswatch-solid não encontrado em ${NEXT} (defina BOOTSWATCH_NEXT)`,
		)
	if (!existsSync(path.join(ROOT, 'dist', 'index.js')))
		throw new Error('rode `npm run build` antes dos testes')

	const { createGenerator, namesModules } = await import(
		pathToFileURL(path.join(NEXT, 'src', 'index.mjs')).href
	)
	const { RUNTIME_CLASSES, loadSources, sourceLocator } = await import(
		pathToFileURL(path.join(NEXT, 'bin', 'build.mjs')).href
	)
	const sources = await loadSources(THEMES)
	const sourceAt = await sourceLocator(sources)

	await rm(CACHE, { recursive: true, force: true })
	const all = await configs()
	for (const [name, options] of Object.entries(all)) {
		const dir = path.join(CACHE, name)
		await mkdir(dir, { recursive: true })
		const built = createGenerator({ ...options, extraClasses: RUNTIME_CLASSES }).build({
			sources,
			sourceAt,
		})
		const write = async (file, content) => {
			await mkdir(path.dirname(path.join(dir, file)), { recursive: true })
			await writeFile(path.join(dir, file), content)
		}
		// só o que a página usa: a base inteira e os temas
		for (const [file, css] of built.files)
			if (file === 'base/all.css' || file.startsWith('themes/')) await write(file, css)
		await write('names.json', JSON.stringify(built.names))
		await write('names.js', namesModules(built.names, built.manifest).get('names.js'))
		await build({
			entryPoints: [path.join(ROOT, 'dist', 'index.js')],
			outfile: path.join(dir, 'runtime.js'),
			bundle: true,
			format: 'iife',
			globalName: 'BSR',
			target: 'es2022',
			plugins: [namesPlugin(path.join(dir, 'names.js'))],
			logLevel: 'warning',
		})
		// a alternativa sem módulo de nomes: lê globalThis.BOOTSWATCH_NAMES
		await build({
			entryPoints: [path.join(ROOT, 'dist', 'index.js')],
			outfile: path.join(dir, 'runtime-global.js'),
			bundle: true,
			format: 'iife',
			globalName: 'BSR',
			target: 'es2022',
			plugins: [namesPlugin(path.join(ROOT, 'dist', 'names-global.js'))],
			logLevel: 'warning',
		})
		log(`  ${name}: ${THEMES.join(', ')} + runtime.js + runtime-global.js`)
	}
	return { RUNTIME_CLASSES }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await prepare()
