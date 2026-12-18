/**
 * Data API explícita.
 *
 * No Bootstrap, importar um componente já registra ouvintes no `document` e no `window`
 * (cliques delegados, `load`, `DOMContentLoaded`). Aqui nada roda na importação: os
 * registros de nível de módulo passam para
 *
 *     export function enableDataApi(root: Document | Element = document): void
 *
 * que registra tudo numa raiz (idempotente por raiz). Dentro dele:
 *
 * - `document` como alvo de ouvinte ou de busca → `root`;
 * - `EventHandler.on(window, EVENT_LOAD_DATA_API, cb)` → `onWindowLoad(cb)`, que roda já
 *   se a página terminou de carregar (o usuário pode chamar `enableDataApi` depois);
 * - `SelectorEngine.find/findOne(x)` sem elemento → busca dentro da raiz;
 * - `enableDismissTrigger`, `eventActionOnPlugin`, `enableHashTarget` recebem a raiz.
 *
 * Bloco `static { … }` com registro (Dialog, Drawer: usam métodos estáticos protegidos)
 * vira o método estático `_registerDataApi(root)`, chamado por `enableDataApi`.
 *
 * Qualquer outro comando de nível de módulo, ou outro uso de `document` dentro dos
 * registros, para o transformador.
 */

import ts from 'typescript'

const ROOT_TYPE = 'Document | Element'
const REGISTRARS = new Set(['enableDismissTrigger', 'enableHashTarget', 'eventActionOnPlugin'])
const MODULE_CALLS = [
	/^EventHandler\.on$/,
	/^document\.addEventListener$/,
	/^onDocumentReady$/,
	/^(enableDismissTrigger|enableHashTarget|eventActionOnPlugin)$/,
]

const calleeText = (call, sf) => call.expression.getText(sf).replace(/\s+/g, '')

const hasDocument = (node) => {
	let found = false
	const visit = (n) => {
		if (found) return
		if (ts.isIdentifier(n) && n.text === 'document' && !isPropertyName(n)) found = true
		else ts.forEachChild(n, visit)
	}
	visit(node)
	return found
}
const isPropertyName = (id) =>
	(ts.isPropertyAccessExpression(id.parent) && id.parent.name === id) ||
	(ts.isPropertyAssignment(id.parent) && id.parent.name === id)

export function wrapDataApi({ file, text, helpers }) {
	const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
	const errors = []
	const where = (node) =>
		`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`
	const fail = (node, message) => {
		errors.push(
			`${where(node)}: ${message}\n    ${node.getText(sf).replace(/\s+/g, ' ').slice(0, 120)}`,
		)
	}

	const removals = [] // { start, end }
	const inPlace = [] // edições dentro de blocos static (ficam no lugar)
	const calls = [] // { pos, text } na ordem do fonte

	/** Edições de um trecho de registro; devolve a lista (posições absolutas). */
	const registrationEdits = (node) => {
		const edits = []
		const visit = (n) => {
			if (ts.isIdentifier(n) && n.text === 'root' && !isPropertyName(n))
				fail(n, '`root` já usado num registro da data API (conflita com o parâmetro)')
			if (ts.isIdentifier(n) && n.text === 'document' && !isPropertyName(n)) {
				const p = n.parent
				const okListener =
					ts.isCallExpression(p) &&
					p.arguments[0] === n &&
					/^EventHandler\.(on|one|off)$/.test(calleeText(p, sf))
				const okMember =
					ts.isPropertyAccessExpression(p) &&
					p.expression === n &&
					/^(addEventListener|removeEventListener|querySelector|querySelectorAll)$/.test(
						p.name.text,
					)
				if (!okListener && !okMember)
					fail(n, '`document` num registro da data API que não é ouvinte nem busca')
				// `document.addEventListener('beforetoggle', e => e.newState)`: o mapa de eventos do
				// Document tipa o evento; o de Element não. Em execução, o método é o mesmo.
				// Sem ponto e vírgula no estilo do fonte: `;(` no começo do comando evita ASI.
				let stmt = n.parent
				while (stmt && !ts.isExpressionStatement(stmt)) stmt = stmt.parent
				const lead = stmt && stmt.getStart(sf) === n.getStart(sf) ? ';' : ''
				edits.push({
					start: n.getStart(sf),
					end: n.getEnd(),
					text: okMember ? `${lead}(root as Document)` : 'root',
				})
			}
			if (ts.isCallExpression(n)) {
				const c = calleeText(n, sf)
				if (
					c === 'EventHandler.on' &&
					n.arguments.length === 3 &&
					n.arguments[0].getText(sf) === 'window' &&
					/LOAD_DATA_API$/.test(n.arguments[1].getText(sf))
				) {
					helpers.theme.add('onWindowLoad')
					edits.push({
						start: n.getStart(sf),
						end: n.arguments[2].getStart(sf),
						text: 'onWindowLoad(',
					})
				}
				if (/^SelectorEngine\.(find|findOne)$/.test(c) && n.arguments.length === 1) {
					helpers.theme.add('rootElement')
					const end = n.arguments[0].getEnd()
					edits.push({ start: end, end, text: ', rootElement(root)' })
				}
				if (REGISTRARS.has(c)) {
					const start = n.arguments[0]?.getStart(sf) ?? n.getEnd() - 1
					edits.push({ start, end: start, text: n.arguments.length ? 'root, ' : 'root' })
				}
			}
			ts.forEachChild(n, visit)
		}
		visit(node)
		return edits
	}
	const applyEdits = (from, to, edits) => {
		let out = text.slice(from, to)
		for (const e of [...edits].sort((a, b) => b.start - a.start))
			out = out.slice(0, e.start - from) + e.text + out.slice(e.end - from)
		return out
	}
	/** Texto do comando (com os comentários de cima), reindentado para dentro da função. */
	const movedText = (stmt) => {
		const fullStart = stmt.getFullStart()
		const body = applyEdits(fullStart, stmt.getEnd(), registrationEdits(stmt))
		return body
			.replace(/^\s*\n/, '')
			.split('\n')
			.map((line) => (line.trim() ? `  ${line}` : ''))
			.join('\n')
	}

	for (const stmt of sf.statements) {
		if (ts.isClassDeclaration(stmt)) {
			for (const member of stmt.members) {
				if (!ts.isClassStaticBlockDeclaration(member) || !hasDocument(member)) continue
				const name = stmt.name?.text
				if (!name) {
					fail(member, 'bloco static com registro numa classe sem nome')
					continue
				}
				// `static {` → `static _registerDataApi(root): void {`
				const open = member.getStart(sf)
				inPlace.push({
					start: open,
					end: member.body.getStart(sf),
					text: `/** @internal registro da data API; use \`enableDataApi\` do módulo */\n  static _registerDataApi(root: ${ROOT_TYPE}): void `,
				})
				inPlace.push(...registrationEdits(member.body))
				calls.push({ pos: open, text: `  ${name}._registerDataApi(root)` })
			}
			continue
		}
		if (!ts.isExpressionStatement(stmt)) {
			if (
				ts.isForStatement(stmt) ||
				ts.isForOfStatement(stmt) ||
				ts.isIfStatement(stmt) ||
				ts.isTryStatement(stmt) ||
				ts.isBlock(stmt)
			)
				fail(
					stmt,
					'comando de nível de módulo que o transformador não sabe mover para `enableDataApi`',
				)
			continue
		}
		const expr = stmt.expression
		const c = ts.isCallExpression(expr) ? calleeText(expr, sf) : null
		if (!c || !MODULE_CALLS.some((re) => re.test(c))) {
			fail(
				stmt,
				'comando de nível de módulo desconhecido (a data API não pode rodar na importação)',
			)
			continue
		}
		calls.push({ pos: stmt.getStart(sf), text: movedText(stmt) })
		removals.push({ start: stmt.getFullStart(), end: stmt.getEnd(), text: '' })
	}

	if (!calls.length) return { text, errors, hasDataApi: false }

	const fn = [
		'',
		'',
		'/**',
		' * Data API (atributos `data-bs-*`) deste componente, registrada em `root` (padrão:',
		' * `document`). Importar o módulo não registra nada; chame uma vez por raiz.',
		' */',
		`const dataApiRoots = new WeakSet<${ROOT_TYPE}>()`,
		'',
		`export function enableDataApi(root: ${ROOT_TYPE} = document): void {`,
		'  if (dataApiRoots.has(root)) {',
		'    return',
		'  }',
		'',
		'  dataApiRoots.add(root)',
		calls
			.sort((a, b) => a.pos - b.pos)
			.map((c) => c.text)
			.join('\n\n'),
		'}',
		'',
	].join('\n')

	let out = text
	for (const e of [...removals, ...inPlace].sort((a, b) => b.start - a.start))
		out = out.slice(0, e.start) + e.text + out.slice(e.end)
	out = `${out.replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '')}${fn}`
	return { text: out, errors, hasDataApi: true }
}

/**
 * `index.ts`: reexporta os componentes, como o Bootstrap, e junta as data APIs num
 * `enableDataApi(root)` só.
 */
export function writeIndex(text, withDataApi) {
	const exports = [...text.matchAll(/^export \{ default as (\w+) \} from '(\.\/[\w-]+\.js)'$/gm)]
	if (!exports.length) throw new Error('index.ts: não achei os `export { default as X }`')
	const modules = exports.filter(([, , from]) =>
		withDataApi.has(from.replace(/^\.\//, '').replace(/\.js$/, '.ts')),
	)
	const imports = modules.map(
		([, name, from]) => `import { enableDataApi as enable${name} } from '${from}'`,
	)
	return [
		text.replace(/\s*$/, ''),
		'',
		...imports,
		'',
		'/**',
		' * Data API de todos os componentes, registrada em `root` (padrão: `document`).',
		' * Cada módulo também exporta o seu `enableDataApi`, para registrar só o que usa.',
		' */',
		`export function enableDataApi(root: ${ROOT_TYPE} = document): void {`,
		...modules.map(([, name]) => `  enable${name}(root)`),
		'}',
		'',
	].join('\n')
}
