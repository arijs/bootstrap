/**
 * Nomes de origem conhecidos: as classes e as custom properties `--bs-*` do
 * `bootstrap.css` da mesma versão do Bootstrap. Servem para validar o que o JS usa e
 * para expandir padrões (`[class*=":drawer"]`, `bs-${NAME}-auto`). Os nomes FINAIS não
 * aparecem aqui: vêm do módulo `#bootswatch-names` em tempo de execução.
 */

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

const require = createRequire(import.meta.url)

/**
 * Igual ao gerador (`next/src/transform.mjs`, `inSelectorContext`): uma tag dentro de
 * `:is()`/`:where()`/`:not()`/`:has()` é seletor; dentro de outro pseudo (`:lang(en)`), não.
 */
const SELECTOR_PSEUDOS = new Set([':is', ':where', ':not', ':has', ':matches'])
/** `html`/`body` viram a classe `body` da raiz, não classe de elemento (gerador: `ROOT_TAGS`). */
const ROOT_TAGS = new Set(['html', 'body'])
const inSelectorContext = (node) => {
	for (let p = node.parent; p; p = p.parent)
		if (p.type === 'pseudo' && !SELECTOR_PSEUDOS.has(p.value.toLowerCase())) return false
	return true
}

export function knownNames() {
	const cssPath = require.resolve('bootstrap/dist/css/bootstrap.css')
	const root = postcss.parse(readFileSync(cssPath, 'utf8'))
	const classes = new Set()
	const vars = new Set()
	const tags = new Set()
	const collect = selectorParser((sel) => {
		sel.walkClasses((node) => {
			classes.add(node.value)
		})
		sel.walkTags((node) => {
			const tag = node.value.toLowerCase()
			if (inSelectorContext(node) && !ROOT_TAGS.has(tag)) tags.add(tag)
		})
	})
	root.walkRules((rule) => {
		if (/keyframes$/.test(rule.parent?.name ?? '')) return
		collect.processSync(rule.selector)
	})
	for (const m of root.toString().matchAll(/--bs-[A-Za-z0-9_-]+/g)) vars.add(m[0])
	return { classes, vars, tags, cssPath }
}

/**
 * Igual a `toIdentifier` do gerador (`arijs/bootswatch-solid`, `next/src/names.mjs`):
 * `md:drawer` → `mdDrawer`. O teste confere contra um `names.js` de verdade.
 */
export function toIdentifier(name) {
	const id = name
		.replace(/[^A-Za-z0-9]+([A-Za-z0-9])?/g, (_, c) => (c ? c.toUpperCase() : ''))
		.replace(/^[A-Z]/, (c) => c.toLowerCase())
	return /^[0-9]/.test(id) ? `_${id}` : id
}

/** Igual a `RESERVED_WORDS` do gerador (`next/src/index.mjs`): ganham `_` no fim. */
const RESERVED_WORDS = new Set(
	(
		'await break case catch class const continue debugger default delete do else enum ' +
		'export extends false finally for function if implements import in instanceof ' +
		'interface let new null package private protected public return static super ' +
		'switch this throw true try typeof var void while with yield arguments eval'
	).split(' '),
)

/** Exports fixos de `names.js`, que vêm antes das classes (uma classe igual ganharia `_`). */
const FIXED_EXPORTS = new Set(['scope', 'themeClasses', 'stamp', 'elements', 'vars', 'body'])

/** Identificador do export de uma classe em `names.js` (`.switch` → `switch_`). */
export const classIdentifier = (name) => {
	const id = toIdentifier(name)
	return RESERVED_WORDS.has(id) ? `${id}_` : id
}

/**
 * Identificador do export da classe de elemento de uma tag (`button` → `elButton`), que
 * o gerador põe em `names.js` no modo `explicit` (padrão).
 */
export const elementIdentifier = (tag) => toIdentifier(`el-${tag}`)

/** Identificador do export de uma custom property em `names.js` (`$carouselInterval`). */
export const varIdentifier = (name) => `$${toIdentifier(name.replace(/^--bs-/, ''))}`

/**
 * Identificadores que colidem entre classes, ou com os exports fixos, os `<tema>Theme` e
 * as classes de elemento (o gerador desambigua com `_` pela ordem).
 * O runtime se recusa a usar qualquer um deles.
 */
export function collidingIdentifiers(classes, tags = []) {
	const seen = new Map()
	const bad = new Set()
	const elements = new Set([...tags].map(elementIdentifier))
	for (const c of classes) {
		const id = classIdentifier(c)
		if (
			FIXED_EXPORTS.has(id) ||
			elements.has(id) ||
			/Theme$/.test(id) ||
			(seen.has(id) && seen.get(id) !== c)
		)
			bad.add(id)
		seen.set(id, c)
	}
	return bad
}
