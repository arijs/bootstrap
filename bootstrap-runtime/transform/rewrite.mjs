/**
 * Reescreve um arquivo do fonte do Bootstrap: todo nome de classe, seletor com classe,
 * custom property `--bs-*` e classe em template HTML passa a vir de `#bootswatch-names`.
 *
 * O tipo de cada literal sai do CONTEXTO sintático (constante `CLASS_NAME_*`, argumento de
 * `classList.add`, de `querySelector`…), não do texto: `'menu'` é classe em
 * `className = 'menu'` e é valor de `role` em `setAttribute('role', 'menu')`. Literal com
 * cara de nome num contexto desconhecido é erro, a menos que uma exceção registrada
 * (`not-names.mjs`) explique por que não é nome.
 */

import selectorParser from 'postcss-selector-parser'
import ts from 'typescript'

import { classIdentifier, collidingIdentifiers, varIdentifier } from './known.mjs'
import { notAName } from './not-names.mjs'

/** Arquivos em que `document.createElement` não ganha carimbo, com o motivo. */
const CREATE_ELEMENT_EXEMPT = {
	'util/template-factory.ts':
		'o <div> é só embrulho para o innerHTML; os elementos do template são carimbados pelo ajuste da TemplateFactory',
}

/** Arquivos em que `x.innerHTML = …` não ganha carimbo, com o motivo. */
const INNER_HTML_EXEMPT = {
	'util/template-factory.ts':
		'conteúdo do usuário (opção html) é responsabilidade dele; o template é carimbado pelo ajuste da TemplateFactory',
	'util/sanitizer.ts': 'lê o innerHTML de um documento separado, criado pelo DOMParser',
}

const HOLE = (i) => `__H${i}__`
const HOLE_RE = /__H(\d+)__/g
const HOLE_TEST = /__H\d+__/

export class TransformError extends Error {}

export function rewriteFile({ file, text, known }) {
	const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
	const colliding = collidingIdentifiers(known.classes, known.tags)
	const errors = []
	const edits = []
	const used = new Map() // identificador em names.js → nome de origem
	const helpers = { names: new Set(), theme: new Set() }
	const jsOnly = new Set()

	const where = (node) => {
		const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
		return `${file}:${line + 1}`
	}
	const fail = (node, message, hint) => {
		const snippet = node.getText(sf).replace(/\s+/g, ' ').slice(0, 120)
		errors.push(`${where(node)}: ${message}\n    ${snippet}${hint ? `\n    → ${hint}` : ''}`)
		return null
	}

	// ---- edições --------------------------------------------------------------------

	/** Texto de `node` com as edições já feitas dentro dele (e as consome). */
	const textWithEdits = (node) => {
		const start = node.getStart(sf)
		const end = node.getEnd()
		const inner = []
		for (let i = edits.length - 1; i >= 0; i--) {
			const e = edits[i]
			if (e.start >= start && e.end <= end) inner.push(...edits.splice(i, 1))
		}
		let out = text.slice(start, end)
		for (const e of inner.sort((a, b) => b.start - a.start))
			out = out.slice(0, e.start - start) + e.text + out.slice(e.end - start)
		return out
	}
	/** Como `textWithEdits`, sem consumir: para montar a substituição de um nó externo. */
	const peekWithEdits = (node) => {
		const start = node.getStart(sf)
		const end = node.getEnd()
		let out = text.slice(start, end)
		for (const e of edits
			.filter((e) => e.start >= start && e.end <= end)
			.sort((a, b) => b.start - a.start))
			out = out.slice(0, e.start - start) + e.text + out.slice(e.end - start)
		return out
	}
	const replace = (node, replacement) => {
		textWithEdits(node) // descarta edições internas já incorporadas em `replacement`
		edits.push({ start: node.getStart(sf), end: node.getEnd(), text: replacement })
	}

	// ---- referências ----------------------------------------------------------------

	const classRef = (node, name) => {
		if (!known.classes.has(name)) jsOnly.add(name)
		const id = classIdentifier(name)
		if (colliding.has(id))
			return fail(
				node,
				`a classe "${name}" tem identificador ambíguo em names.js (${id})`,
				'resolver a colisão no gerador',
			)
		used.set(id, name)
		return `N_${id}`
	}
	const varRef = (node, name) => {
		if (!known.vars.has(name))
			return fail(node, `custom property "${name}" não existe no bootstrap.css`)
		const id = varIdentifier(name)
		used.set(id, name)
		return `N_${id}`
	}

	// ---- partes de um literal (texto cozido + buracos) -------------------------------

	const partsOf = (node) => {
		if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
			return [{ text: node.text }]
		const parts = [{ text: node.head.text }]
		for (const span of node.templateSpans) {
			parts.push({ hole: span.expression })
			parts.push({ text: span.literal.text })
		}
		return parts.filter((p) => p.hole || p.text !== '')
	}
	/** Texto com marcadores no lugar dos buracos + a lista dos buracos. */
	const withPlaceholders = (parts) => {
		const holes = []
		let s = ''
		for (const p of parts) {
			if (p.hole) {
				s += HOLE(holes.length)
				holes.push(p.hole)
			} else s += p.text
		}
		return { s, holes }
	}
	const holeText = (hole) => peekWithEdits(hole)

	// ---- emissão ---------------------------------------------------------------------

	/** Segmentos (string | { expr }) → expressão JS. */
	const emit = (segs) => {
		const merged = []
		for (const seg of segs) {
			if (typeof seg === 'string' && typeof merged.at(-1) === 'string')
				merged[merged.length - 1] += seg
			else if (seg !== '') merged.push(seg)
		}
		if (merged.length === 1 && typeof merged[0] !== 'string') return merged[0].expr
		if (merged.every((s) => typeof s === 'string'))
			return `'${merged.join('').replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
		const body = merged
			.map((s) =>
				typeof s === 'string'
					? s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
					: `\${${s.expr}}`,
			)
			.join('')
		return `\`${body}\``
	}
	/** Texto com marcadores → segmentos, devolvendo os buracos como expressões. */
	const unplace = (s, holes) => {
		const segs = []
		let last = 0
		for (const m of s.matchAll(/\[__H(\d+)__\]|__H(\d+)__/g)) {
			segs.push(s.slice(last, m.index))
			segs.push({ expr: holeText(holes[Number(m[1] ?? m[2])]) })
			last = m.index + m[0].length
		}
		segs.push(s.slice(last))
		return segs
	}
	const table = (entries) => `{ ${entries.map(([k, v]) => `'${k}': ${v}`).join(', ')} }`
	const patternRe = (s) =>
		new RegExp(
			`^${s
				.split(HOLE_RE)
				.map((piece, i) => (i % 2 ? '(.+)' : piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
				.join('')}$`,
		)

	// ---- classes ---------------------------------------------------------------------

	/** Um token de classe (com ou sem buracos) → expressão do nome final. */
	const classToken = (node, token, holes, classBindings) => {
		const only = /^__H(\d+)__$/.exec(token)
		if (only) {
			const hole = holes[Number(only[1])]
			if (ts.isIdentifier(hole) && classBindings.has(hole.text))
				return { expr: holeText(hole) }
			return fail(
				node,
				'expressão em posição de classe que não é uma constante de classe conhecida',
				'registrar um padrão ou um ajuste manual',
			)
		}
		if (HOLE_TEST.test(token)) {
			const re = patternRe(token)
			const matches = [...known.classes].filter((c) => re.test(c)).sort()
			if (!matches.length)
				return fail(node, `padrão de classe "${token}" não casa com nenhuma classe`)
			helpers.names.add('pick')
			const entries = matches.map((c) => [c, classRef(node, c)])
			return { expr: `pick(${table(entries)}, ${emit(unplace(token, holes))})` }
		}
		const ref = classRef(node, token)
		return ref && { expr: ref }
	}
	const rewriteClassList = (node, parts, classBindings) => {
		const { s, holes } = withPlaceholders(parts)
		const segs = []
		let changed = false
		for (const piece of s.split(/(\s+)/)) {
			if (piece === '' || /^\s+$/.test(piece)) {
				segs.push(piece)
				continue
			}
			const out = classToken(node, piece, holes, classBindings)
			if (!out) return null
			if (!/^__H\d+__$/.test(piece)) changed = true
			segs.push(out)
		}
		return changed ? emit(segs) : null
	}

	// ---- seletores -------------------------------------------------------------------

	const nodeSpan = (n) => {
		const str = String(n)
		const before = n.spaces?.before ?? ''
		const after = n.spaces?.after ?? ''
		return {
			start: n.sourceIndex,
			end: n.sourceIndex + str.length - before.length - after.length,
		}
	}
	const CLASS_ATTR = {
		'*=': (name, v) => name.includes(v),
		'^=': (name, v) => name.startsWith(v),
		'$=': (name, v) => name.endsWith(v),
		'~=': (name, v) => name === v,
		'=': (name, v) => name === v,
		'|=': (name, v) => name === v || name.startsWith(`${v}-`),
	}
	const rewriteSelector = (node, parts, classBindings) => {
		const placed = withPlaceholders(parts)
		const { holes } = placed
		// Buraco que não continua um nome (`.x${y}` continua; `${SELECTOR_X}, …` não) é um pedaço
		// de seletor: vira `[__Hn__]`, que o parser lê como um simples composto e não confunde
		// com o nome de classe ao lado.
		const isFragment = (i) => /selector/i.test(holes[i].getText(sf))
		const s = placed.s.replace(/(?<![\w.-])__H(\d+)__|__H(\d+)__/g, (m, free, glued) =>
			free !== undefined || isFragment(Number(glued)) ? `[__H${free ?? glued}__]` : m,
		)
		let ast
		try {
			ast = selectorParser().astSync(s)
		} catch (e) {
			return fail(node, `seletor que não consegui ler: ${e.message}`)
		}
		const reps = []
		ast.walkClasses((n) => {
			const span = nodeSpan(n)
			const out = classToken(node, n.value, holes, classBindings)
			if (!out) return
			helpers.names.add('sel')
			reps.push({ ...span, segs: [{ expr: `sel(${out.expr})` }] })
		})
		ast.walkAttributes((n) => {
			if (n.attribute !== 'class') return
			const span = nodeSpan(n)
			if (!n.operator) return fail(node, '`[class]` sem operador num seletor do JS')
			if (HOLE_TEST.test(n.value ?? '')) {
				return fail(node, '`[class…]` com expressão', 'registrar um ajuste manual')
			}
			const match = CLASS_ATTR[n.operator]
			const matched = [...known.classes].filter((c) => match(c, n.value)).sort()
			if (!matched.length)
				return fail(
					node,
					`\`[class${n.operator}"${n.value}"]\` não casa com nenhuma classe`,
				)
			helpers.names.add('sel')
			const segs = [':is(']
			matched.forEach((c, i) => {
				if (i) segs.push(', ')
				segs.push({ expr: `sel(${classRef(node, c)})` })
			})
			segs.push(')')
			reps.push({ ...span, segs })
		})
		if (!reps.length) return null
		reps.sort((a, b) => a.start - b.start)
		const segs = []
		let last = 0
		for (const r of reps) {
			segs.push(...unplace(s.slice(last, r.start), holes), ...r.segs)
			last = r.end
		}
		segs.push(...unplace(s.slice(last), holes))
		return emit(segs)
	}

	// ---- custom properties -----------------------------------------------------------

	const rewriteVar = (node, parts) => {
		const { s, holes } = withPlaceholders(parts)
		if (!holes.length) {
			if (!s.startsWith('--bs-')) return null // `--drawer-inline`: o gerador não renomeia
			return varRef(node, s)
		}
		if (!s.startsWith('--')) return null // `padding-${side}`: propriedade CSS comum
		const re = patternRe(s)
		const matches = [...known.vars].filter((v) => re.test(v)).sort()
		if (!matches.length)
			return fail(node, `padrão de custom property "${s}" não casa com nenhuma`)
		helpers.names.add('pickVar')
		const entries = matches.map((v) => [v, varRef(node, v)])
		return `pickVar(${table(entries)}, ${emit(unplace(s, holes))})`
	}

	// ---- HTML ------------------------------------------------------------------------

	const rewriteHtml = (node, parts, classBindings) => {
		const { s, holes } = withPlaceholders(parts)
		const segs = []
		let last = 0
		for (const m of s.matchAll(/class="([^"]*)"/g)) {
			const valueStart = m.index + 'class="'.length
			segs.push(...unplace(s.slice(last, valueStart), holes))
			for (const piece of m[1].split(/(\s+)/)) {
				if (piece === '' || /^\s+$/.test(piece)) segs.push(piece)
				else {
					const out = classToken(node, piece, holes, classBindings)
					if (!out) return null
					segs.push(out)
				}
			}
			last = valueStart + m[1].length
		}
		segs.push(...unplace(s.slice(last), holes))
		return emit(segs)
	}

	// ---- contexto --------------------------------------------------------------------

	/** Sobe por parênteses, ternários, `+`, `??`, `||` até o nó que dá sentido ao literal. */
	const anchorOf = (node) => {
		let child = node
		let p = node.parent
		while (p) {
			if (
				ts.isParenthesizedExpression(p) ||
				ts.isNonNullExpression(p) ||
				ts.isAsExpression(p)
			) {
			} else if (ts.isConditionalExpression(p) && child !== p.condition) {
			} else if (
				ts.isBinaryExpression(p) &&
				[
					ts.SyntaxKind.PlusToken,
					ts.SyntaxKind.QuestionQuestionToken,
					ts.SyntaxKind.BarBarToken,
				].includes(p.operatorToken.kind)
			) {
			} else break
			child = p
			p = p.parent
		}
		return { parent: p, child }
	}
	const calleeOf = (call) =>
		call.expression.getText(sf).replace(/\?\./g, '.').replace(/!/g, '').replace(/\s+/g, '')
	const NAMED_CONST = [
		[/^CLASS_NAME_/, 'class'],
		[/^(NOT_)?SELECTOR_/, 'selector'],
		[/^PROPERTY_/, 'var'],
	]
	const kindOfConst = (name) => NAMED_CONST.find(([re]) => re.test(name))?.[1] ?? null
	/** `CLASS_NAME_DEEPER_CHILDREN = \`:scope .${…} .${…}\`` tem prefixo de classe e é seletor. */
	const isSelectorText = (node) =>
		/[.:#[\s>+~,]/.test(
			partsOf(node)
				.map((p) => (p.hole ? 'x' : p.text))
				.join(''),
		)
	const kindOfDecl = (name, node) => {
		const kind = kindOfConst(name)
		return kind === 'class' && isSelectorText(node) ? 'selector' : kind
	}

	const kindOf = (node) => {
		const { parent: p, child } = anchorOf(node)
		if (!p) return null
		if (ts.isVariableDeclaration(p)) {
			const name = p.name.getText(sf)
			// `const selector = \`${stringSelector}:not(.disabled)…\`` (eventAction)
			if (name === 'selector') return 'selector'
			return kindOfDecl(name, node)
		}
		if (ts.isPropertyAssignment(p)) {
			const decl = p.parent?.parent
			if (decl && ts.isVariableDeclaration(decl))
				return kindOfDecl(decl.name.getText(sf), node)
			return null
		}
		if (ts.isCallExpression(p)) {
			const i = p.arguments.indexOf(child)
			if (i < 0) return null
			const c = calleeOf(p)
			if (/\.classList\.(add|remove)$/.test(c)) return 'class'
			if (/\.classList\.(toggle|contains)$/.test(c)) return i === 0 ? 'class' : null
			if (/\.classList\.replace$/.test(c)) return 'class'
			if (/^SelectorEngine\.(find|findOne)$/.test(c)) return i === 0 ? 'selector' : null
			if (/^SelectorEngine\.(closest|parents|prev|next)$/.test(c))
				return i === 1 ? 'selector' : null
			if (/(^|\.)(querySelector|querySelectorAll|closest|matches)$/.test(c))
				return i === 0 ? 'selector' : null
			if (/^EventHandler\.(on|one|off)$/.test(c)) return i === 2 ? 'selector' : null
			// chamadas nos componentes, antes de data-api.mjs pôr a raiz como 1º argumento
			if (c === 'eventActionOnPlugin') return i === 2 ? 'selector' : null
			// chamada interna, já com a raiz (ajuste de util/component-functions.ts)
			if (c === 'eventAction') return i === 2 ? 'selector' : null
			if (/(getPropertyValue|setProperty|removeProperty)$/.test(c))
				return i === 0 ? 'var' : null
			return null
		}
		if (
			ts.isBinaryExpression(p) &&
			p.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			child === p.right &&
			/\.className$/.test(p.left.getText(sf))
		)
			return 'class'
		if (ts.isReturnStatement(p)) {
			let m = p.parent
			while (m && !ts.isMethodDeclaration(m)) m = m.parent
			if (m && /ClassName$/.test(m.name.getText(sf))) return 'class'
		}
		return null
	}

	/** Texto com cara de nome do Bootstrap (para literais em contexto desconhecido). */
	const looksLikeName = (parts) => {
		const s = parts.map((p) => (p.hole ? ' ' : p.text)).join('')
		const trimmed = s.trim()
		if (/\[class[*^$|~]?=/.test(s)) return 'seletor de atributo class'
		if (trimmed && !/\s/.test(trimmed) && known.classes.has(trimmed))
			return `classe "${trimmed}"`
		for (const m of s.matchAll(/\.((?:\\.|[\w-])+)/g))
			if (known.classes.has(m[1].replace(/\\/g, ''))) return `seletor com ".${m[1]}"`
		return null
	}

	// ---- classes declaradas no arquivo ---------------------------------------------

	const classBindings = new Set()
	for (const st of sf.statements)
		if (ts.isVariableStatement(st))
			for (const d of st.declarationList.declarations)
				if (
					/^CLASS_NAME_/.test(d.name.getText(sf)) &&
					d.initializer &&
					!isSelectorText(d.initializer)
				)
					classBindings.add(d.name.getText(sf))

	// ---- percurso --------------------------------------------------------------------

	const isLiteral = (n) =>
		ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)

	const handleLiteral = (node) => {
		const parts = partsOf(node)
		const cooked = parts.map((p) => (p.hole ? HOLE(0) : p.text)).join('')
		let kind = kindOf(node)
		if (!kind && /^--/.test(cooked)) kind = 'var'
		if (!kind && /class="/.test(cooked)) kind = 'html'
		if (!kind) {
			const looks = looksLikeName(parts)
			if (looks && !notAName(node, sf))
				fail(
					node,
					`${looks} num contexto que o transformador não conhece`,
					'ensinar o contexto em rewrite.mjs ou registrar a exceção em not-names.mjs',
				)
			return
		}
		let out = null
		if (kind === 'class') out = rewriteClassList(node, parts, classBindings)
		else if (kind === 'selector') out = rewriteSelector(node, parts, classBindings)
		else if (kind === 'var') out = rewriteVar(node, parts)
		else if (kind === 'html') out = rewriteHtml(node, parts, classBindings)
		if (out) replace(node, out)
	}

	const enclosingThisIsComponent = (node) => {
		let p = node.parent
		while (p) {
			if (ts.isFunctionExpression(p) || ts.isFunctionDeclaration(p)) return false
			if (ts.isMethodDeclaration(p) || ts.isConstructorDeclaration(p)) return true
			p = p.parent
		}
		return false
	}

	const visit = (node) => {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
		ts.forEachChild(node, visit)
		if (isLiteral(node)) {
			handleLiteral(node)
			return
		}
		// document.createElement(tag) → createElement(tag, this._element): carimbo do tema
		if (ts.isCallExpression(node) && calleeOf(node) === 'document.createElement') {
			if (CREATE_ELEMENT_EXEMPT[file]) return
			if (!enclosingThisIsComponent(node))
				return fail(
					node,
					'`document.createElement` fora de método de componente (sem `this._element`)',
				)
			helpers.theme.add('createElement')
			replace(
				node,
				`createElement(${node.arguments.map(peekWithEdits).join(', ')}, this._element)`,
			)
			return
		}
		// el.className = v → setClassName(el, v): não perde o carimbo
		if (
			ts.isBinaryExpression(node) &&
			node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			ts.isPropertyAccessExpression(node.left) &&
			node.left.name.text === 'className'
		) {
			if (!ts.isExpressionStatement(node.parent))
				return fail(node, 'atribuição a `className` usada como valor')
			helpers.theme.add('setClassName')
			const target = peekWithEdits(node.left.expression)
			const value = peekWithEdits(node.right)
			replace(node, `setClassName(${target}, ${value})`)
			return
		}
		// el.innerHTML = html → setInnerHTML(el, html, this._element): carimba os elementos novos
		if (
			ts.isBinaryExpression(node) &&
			node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			ts.isPropertyAccessExpression(node.left) &&
			node.left.name.text === 'innerHTML'
		) {
			if (INNER_HTML_EXEMPT[file]) return
			if (!ts.isExpressionStatement(node.parent))
				return fail(node, 'atribuição a `innerHTML` usada como valor')
			if (!enclosingThisIsComponent(node))
				return fail(node, '`innerHTML` fora de método de componente (sem `this._element`)')
			helpers.theme.add('setInnerHTML')
			replace(
				node,
				`setInnerHTML(${peekWithEdits(node.left.expression)}, ${peekWithEdits(node.right)}, this._element)`,
			)
		}
	}
	visit(sf)

	let out = text
	for (const e of edits.sort((a, b) => b.start - a.start))
		out = out.slice(0, e.start) + e.text + out.slice(e.end)

	return { text: out, errors, used, helpers, jsOnly }
}
