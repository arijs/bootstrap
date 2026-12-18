/**
 * Testes sem navegador:
 *
 * - nenhum nome do Bootstrap sobra como literal no runtime compilado, fora dos homônimos
 *   revisados em `literals-allowed.json`;
 * - todo nome que o runtime importa existe no names.js de cada configuração, com o mesmo
 *   valor do names.json;
 * - as classes só do JS são exatamente `RUNTIME_CLASSES` do gerador;
 * - componentes independentes: o grafo de imports entre componentes é o mesmo do
 *   Bootstrap original (importar um não puxa outros a mais).
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { build } from 'esbuild'

import { scanLiterals } from './lib/literals.mjs'
import { CACHE, ROOT } from './prepare.mjs'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))

export async function runStatic({ configs, runtimeClasses, report }) {
	// ---- literais ------------------------------------------------------------------------
	{
		const allowed = read(path.join(ROOT, 'test', 'literals-allowed.json'))
		const key = (f) => `${f.file}\u0000${f.literal}\u0000${f.context}`
		const allowedKeys = new Set(allowed.map(key))
		const found = scanLiterals(path.join(ROOT, 'dist'))
		const foundKeys = new Set(found.map(key))
		const fresh = found.filter((f) => !allowedKeys.has(key(f)))
		const stale = allowed.filter((f) => !foundKeys.has(key(f)))
		const test = `literais: nenhum nome do Bootstrap no runtime (${found.length} homônimos revisados)`
		if (fresh.length || stale.length)
			report.fail(
				test,
				[
					...fresh.map(
						(f) =>
							`novo: ${f.file} ${JSON.stringify(f.literal)} [${f.hits.join(', ')}] em: ${f.context}`,
					),
					...stale.map(
						(f) =>
							`revisado e sumiu (atualizar a lista): ${f.file} ${JSON.stringify(f.literal)}`,
					),
				]
					.slice(0, 20)
					.join('\n    '),
			)
		else report.pass(test)
	}

	// ---- nomes usados x names.js ------------------------------------------------------------
	const used = read(path.join(ROOT, 'gen', 'names-used.json'))
	for (const config of configs) {
		const names = read(path.join(CACHE, config, 'names.json'))
		const mod = await import(pathToFileURL(path.join(CACHE, config, 'names.js')).href)
		const problems = []
		for (const [id, source] of Object.entries(used.classes))
			if (mod[id] === undefined) problems.push(`names.js sem ${id} (classe "${source}")`)
			else if (mod[id] !== names.classes[source])
				problems.push(`${id} = ${mod[id]}, names.json diz ${names.classes[source]}`)
		for (const [id, source] of Object.entries(used.vars))
			if (mod[id] === undefined) problems.push(`names.js sem ${id} (var "${source}")`)
			else if (mod[id] !== names.vars[source])
				problems.push(`${id} = ${mod[id]}, names.json diz ${names.vars[source]}`)
		for (const id of ['scope', 'themeClasses', 'stamp', 'vars'])
			if (!(id in mod)) problems.push(`names.js sem ${id}`)
		if (mod.scope === 'stamped' && !mod.stamp) problems.push('modo stamped sem stamp')
		for (const [id, tag] of Object.entries(used.elements))
			if (mod[id] !== names.elements?.[tag])
				problems.push(
					`${id} = ${mod[id]}, names.json diz ${names.elements?.[tag]} (<${tag}>)`,
				)
		const count =
			Object.keys(used.classes).length +
			Object.keys(used.vars).length +
			Object.keys(used.elements).length
		const test = `${config} · os ${count} nomes que o runtime importa existem em names.js`
		if (problems.length) report.fail(test, problems.slice(0, 10).join('\n    '))
		else report.pass(test)
	}

	// ---- classes só do JS ------------------------------------------------------------------
	{
		const jsOnly = read(path.join(ROOT, 'gen', 'js-only-classes.json'))
		const want = [...runtimeClasses].sort()
		const test = 'classes só do JS = RUNTIME_CLASSES do gerador'
		if (JSON.stringify(jsOnly) !== JSON.stringify(want))
			report.fail(
				test,
				`transformador: ${JSON.stringify(jsOnly)}\n    gerador: ${JSON.stringify(want)}`,
			)
		else report.pass(test)
	}

	// ---- componentes independentes ---------------------------------------------------------
	{
		const src = path.join(ROOT, 'node_modules', 'bootstrap', 'js', 'src')
		const components = componentFiles(src)
		const graph = async (dir, ext, plugins = []) => {
			const out = {}
			for (const c of components) {
				const r = await build({
					entryPoints: [path.join(dir, `${c}${ext}`)],
					bundle: true,
					write: false,
					metafile: true,
					format: 'esm',
					external: ['@floating-ui/dom', 'vanilla-calendar-pro', '#bootswatch-names'],
					plugins,
					logLevel: 'silent',
				})
				out[c] = Object.keys(r.metafile.inputs)
					.map((f) => path.basename(f).replace(/\.(ts|js)$/, ''))
					.filter((f) => components.includes(f) && f !== c)
					.sort()
			}
			return out
		}
		const original = await graph(src, '.ts')
		const generated = await graph(path.join(ROOT, 'dist'), '.js')
		const problems = components
			.filter((c) => JSON.stringify(original[c]) !== JSON.stringify(generated[c]))
			.map((c) => `${c}: original puxa [${original[c]}], runtime puxa [${generated[c]}]`)
		const test = `componentes independentes: ${components.length} módulos puxam os mesmos componentes que no Bootstrap`
		if (problems.length) report.fail(test, problems.join('\n    '))
		else report.pass(test)
	}
}

/** Os componentes = os `export { default as X } from './x.js'` do index.ts original. */
function componentFiles(src) {
	const index = readFileSync(path.join(src, 'index.ts'), 'utf8')
	return [...index.matchAll(/from '\.\/([\w-]+)\.js'/g)].map((m) => m[1])
}
