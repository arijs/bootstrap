#!/usr/bin/env node
/**
 * Gera o runtime a partir do fonte TypeScript do Bootstrap 6 (pacote npm `bootstrap`):
 *
 *   node_modules/bootstrap/js/src/**.ts  →  gen/**.ts
 *
 * 1. ajustes ancorados (`transform/patches.mjs`): os pontos que a regra automática não
 *    resolve; cada um procura o trecho original exato;
 * 2. reescrita dos nomes (`transform/rewrite.mjs`);
 * 3. data API explícita (`transform/data-api.mjs`): os registros de nível de módulo vão
 *    para `enableDataApi(raiz)`;
 * 4. imports de `#bootswatch-names` e do apoio em `gen/runtime/`.
 *
 * Qualquer padrão desconhecido para o script com a lista de arquivo:linha.
 */

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { wrapDataApi, writeIndex } from '../transform/data-api.mjs'
import { elementIdentifier, knownNames } from '../transform/known.mjs'
import { applyPatches, PATCHES } from '../transform/patches.mjs'
import { rewriteFile } from '../transform/rewrite.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const require = createRequire(import.meta.url)
const BOOTSTRAP = path.resolve(
	path.dirname(require.resolve('bootstrap/dist/css/bootstrap.css')),
	'..',
	'..',
)
const SRC = path.join(BOOTSTRAP, 'js', 'src')
const GEN = path.join(ROOT, 'gen')
const VERSION = JSON.parse(readFileSync(path.join(BOOTSTRAP, 'package.json'), 'utf8')).version

const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
	)

/** Insere os imports depois do último import do arquivo. */
function addImports(text, file, { used, helpers }) {
	const lines = []
	if (used.size) {
		const names = [...used.keys()].sort().map((id) => `${id} as N_${id}`)
		lines.push(`import { ${names.join(', ')} } from '#bootswatch-names'`)
	}
	const rel = (target) => {
		const r = path.posix.relative(path.posix.dirname(file), target)
		return r.startsWith('.') ? r : `./${r}`
	}
	if (helpers.names.size)
		lines.push(
			`import { ${[...helpers.names].sort().join(', ')} } from '${rel('runtime/names.js')}'`,
		)
	if (helpers.theme.size)
		lines.push(
			`import { ${[...helpers.theme].sort().join(', ')} } from '${rel('runtime/theme.js')}'`,
		)
	if (!lines.length) return text
	const imports = [...text.matchAll(/^import[\s\S]*?from '[^']+'\n/gm)]
	const at = imports.length ? imports.at(-1).index + imports.at(-1)[0].length : 0
	return `${text.slice(0, at)}${lines.join('\n')}\n${text.slice(at)}`
}

function main() {
	const known = knownNames()
	const files = walk(SRC)
		.filter((f) => f.endsWith('.ts'))
		.map((f) => path.relative(SRC, f).split(path.sep).join('/'))
		.sort()
	const errors = []
	const outputs = new Map()
	const used = new Map()
	const jsOnly = new Set()
	const withDataApi = new Set()

	const {
		patched,
		errors: patchErrors,
		imports,
	} = applyPatches(new Map(files.map((f) => [f, readFileSync(path.join(SRC, f), 'utf8')])), {
		known,
	})
	errors.push(...patchErrors)

	for (const file of files) {
		if (file === 'index.ts') continue
		const r = rewriteFile({ file, text: patched.get(file), known })
		for (const name of imports.get(file)?.theme ?? []) r.helpers.theme.add(name)
		for (const name of imports.get(file)?.names ?? []) r.helpers.names.add(name)
		errors.push(...r.errors)
		for (const [id, name] of r.used) used.set(id, name)
		for (const c of r.jsOnly) jsOnly.add(c)
		const wrapped = wrapDataApi({ file, text: r.text, helpers: r.helpers })
		errors.push(...wrapped.errors)
		if (wrapped.hasDataApi) withDataApi.add(file)
		outputs.set(file, addImports(wrapped.text, file, r))
	}

	if (errors.length) {
		console.error(`\n${errors.length} problema(s) no fonte do Bootstrap ${VERSION}:\n`)
		for (const e of errors) console.error(`- ${e}\n`)
		process.exit(1)
	}

	rmSync(GEN, { recursive: true, force: true })
	for (const [file, text] of outputs) {
		mkdirSync(path.dirname(path.join(GEN, file)), { recursive: true })
		writeFileSync(path.join(GEN, file), text)
	}
	writeFileSync(path.join(GEN, 'index.ts'), writeIndex(patched.get('index.ts'), withDataApi))
	cpSync(path.join(ROOT, 'src', 'runtime'), path.join(GEN, 'runtime'), { recursive: true })
	const elements = [...known.tags].sort().map((tag) => [elementIdentifier(tag), tag])
	writeFileSync(path.join(GEN, 'runtime', 'elements.ts'), elementsModule(elements))

	const sorted = [...used].sort(([a], [b]) => (a < b ? -1 : 1))
	writeFileSync(
		path.join(GEN, 'names-used.json'),
		`${JSON.stringify(
			{
				bootstrap: VERSION,
				classes: Object.fromEntries(sorted.filter(([id]) => !id.startsWith('$'))),
				vars: Object.fromEntries(sorted.filter(([id]) => id.startsWith('$'))),
				elements: Object.fromEntries(elements),
			},
			null,
			'\t',
		)}\n`,
	)
	writeFileSync(
		path.join(GEN, 'js-only-classes.json'),
		`${JSON.stringify([...jsOnly].sort(), null, '\t')}\n`,
	)
	writeFileSync(path.join(GEN, 'bootswatch-names.d.ts'), namesTypes(sorted, elements))
	writeFileSync(path.join(GEN, 'names-global.ts'), namesGlobal(sorted, elements))

	console.log(
		`bootstrap ${VERSION}: ${outputs.size + 1} arquivos em gen/, ${sorted.length} nomes ` +
			`(${jsOnly.size} só do JS), ${PATCHES.length} ajustes manuais`,
	)
}

/**
 * `runtime/elements.ts`: tag → classe de elemento (`button` → `el-button` no modo
 * `explicit` do gerador), para as tags que o `bootstrap.css` estiliza. O runtime põe a
 * classe em todo elemento que ele cria.
 */
function elementsModule(elements) {
	return [
		'// Gerado por bin/transform.mjs: as tags que o bootstrap.css estiliza e a classe de',
		'// elemento de cada uma (modo `explicit` do gerador: `button` → `el-button`).',
		`import { ${elements.map(([id]) => id).join(', ')} } from '#bootswatch-names'`,
		'',
		'export const ELEMENT_CLASSES: ReadonlyMap<string, string> = new Map(',
		'\t(',
		'\t\t[',
		...elements.map(([id, tag]) => `\t\t\t['${tag}', ${id}],`),
		'\t\t] as [string, string | null | undefined][]',
		'\t).filter((e): e is [string, string] => typeof e[1] === "string"),',
		')',
		'',
	].join('\n')
}

/** Tipos do módulo `#bootswatch-names`, só com o que o runtime usa. */
function namesTypes(sorted, elements) {
	return [
		'// Gerado por bin/transform.mjs: o que o runtime importa de `#bootswatch-names`.',
		"declare module '#bootswatch-names' {",
		"\texport const scope: 'native' | 'stamped'",
		'\texport const themeClasses: readonly string[]',
		'\texport const stamp: string | null',
		'\texport const vars: string',
		...sorted.map(([id, name]) => `\t/** \`${name}\` */\n\texport const ${id}: string`),
		...elements.map(([id, tag]) => `\t/** \`<${tag}>\` */\n\texport const ${id}: string`),
		'}',
		'',
	].join('\n')
}

/**
 * Alternativa ao `names.js`: lê `globalThis.BOOTSWATCH_NAMES` (o `names.json` do gerador) no
 * carregamento e exporta os mesmos identificadores. O objeto tem de existir antes.
 */
function namesGlobal(sorted, elements) {
	return [
		'// Gerado por bin/transform.mjs. Use no lugar de `names.js` quando os nomes vierem de',
		'// um objeto: `globalThis.BOOTSWATCH_NAMES` = o `names.json` do gerador, definido ANTES',
		'// de o runtime carregar.',
		'type Names = {',
		"\tscope: 'native' | 'stamped'",
		'\troot: { vars: string }',
		'\tstamp?: string | null',
		'\tthemes: Record<string, string>',
		'\tclasses: Record<string, string>',
		'\tvars: Record<string, string>',
		'\telements?: Record<string, string>',
		'}',
		'const names = (globalThis as { BOOTSWATCH_NAMES?: Names }).BOOTSWATCH_NAMES',
		"if (!names) throw new Error('bootstrap-runtime: defina globalThis.BOOTSWATCH_NAMES antes de carregar o runtime')",
		"const get = (space: 'classes' | 'vars', source: string): string => {",
		'\tconst value = names[space][source]',
		'\tif (value === undefined) throw new Error(`bootstrap-runtime: "${source}" não está em BOOTSWATCH_NAMES.${space}`)',
		'\treturn value',
		'}',
		'export const scope = names.scope',
		'export const themeClasses = Object.values(names.themes)',
		'export const stamp = names.stamp ?? null',
		'export const vars = names.root.vars',
		...sorted.map(
			([id, name]) =>
				`export const ${id} = get('${id.startsWith('$') ? 'vars' : 'classes'}', '${name}')`,
		),
		'// classes de elemento: só existem no modo `explicit` do gerador',
		...elements.map(([id, tag]) => `export const ${id} = names.elements?.['${tag}'] ?? null`),
		'',
	].join('\n')
}

main()
