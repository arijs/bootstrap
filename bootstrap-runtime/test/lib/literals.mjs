/**
 * Literais do runtime compilado (dist/) com texto de nome do Bootstrap: classe inteira,
 * `.classe` em seletor, `class="…"` ou `--bs-*`. Ignora chaves de objeto (as tabelas de
 * `pick`/`pickVar` usam o nome de origem como chave), `names-global.js` (lê o
 * names.json pelo nome de origem) e `runtime/elements.js` (tabela gerada de tag → classe
 * de elemento: `h1`, `table`, `small` ali são tags; o teste estático confere cada uma
 * contra o `names.json`).
 *
 * Implementação separada da do transformador: só olha o texto e a posição no JS final.
 */

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import ts from 'typescript'

import { knownNames } from '../../transform/known.mjs'

const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
	)

export function scanLiterals(dist) {
	const { classes } = knownNames()
	const found = []
	for (const file of walk(dist).filter((f) => f.endsWith('.js'))) {
		const rel = path.relative(dist, file).split(path.sep).join('/')
		if (rel === 'names-global.js' || rel === 'runtime/elements.js') continue
		const text = readFileSync(file, 'utf8')
		const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
		const visit = (n) => {
			let pieces = []
			if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) pieces = [n.text]
			else if (ts.isTemplateExpression(n))
				pieces = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)]
			const isKey =
				n.parent &&
				(ts.isPropertyAssignment(n.parent) || ts.isPropertyDeclaration(n.parent)) &&
				n.parent.name === n
			if (!isKey)
				for (const piece of pieces) {
					const hits = new Set()
					if (classes.has(piece.trim())) hits.add(piece.trim())
					for (const m of piece.matchAll(/(?:^|[^\w-])\.([A-Za-z][\w-]*)/g))
						if (classes.has(m[1])) hits.add(`.${m[1]}`)
					for (const m of piece.matchAll(/class="([^"]*)"/g))
						for (const c of m[1].split(/\s+/))
							if (classes.has(c)) hits.add(`class="${c}"`)
					for (const m of piece.matchAll(/--bs-[\w-]*/g)) hits.add(m[0])
					if (hits.size) {
						const line = text
							.split('\n')
							[sf.getLineAndCharacterOfPosition(n.getStart(sf)).line].trim()
						found.push({
							file: rel,
							literal: piece,
							hits: [...hits],
							context: line.slice(0, 160),
						})
					}
				}
			ts.forEachChild(n, visit)
		}
		visit(sf)
	}
	return found
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()))
	for (const f of scanLiterals(path.resolve('dist')))
		console.log(`${f.file}\t${JSON.stringify(f.literal)}\t${f.context}`)
