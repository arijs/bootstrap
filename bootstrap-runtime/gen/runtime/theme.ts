/**
 * Raiz do tema e carimbo.
 *
 * Raiz do tema = ancestral mais próximo com a classe `vars` do módulo de nomes (junto da
 * classe do tema). Com temas aninhados, é a de dentro. No modo `stamped` cada elemento
 * estilizado precisa de duas classes: o carimbo genérico (`stamp`, da base comum a todos
 * os temas) e a classe do tema. O runtime carimba só o que ele mesmo cria.
 *
 * Escrito à mão; o transformador copia para `gen/runtime/`.
 */

import { stamp as genericStamp, scope, themeClasses, vars } from '#bootswatch-names'

import { sel } from './names.js'

const THEMES = new Set<string>(themeClasses)
const stamped = scope === 'stamped'
if (stamped && !genericStamp)
	throw new Error('bootstrap-runtime: módulo de nomes no modo stamped sem o carimbo `stamp`')
/** As classes de carimbo: a genérica e as de tema (as que `setClassName` preserva). */
const isStampClass = (name: string): boolean => name === genericStamp || THEMES.has(name)

/** As classes que um elemento sob a raiz `root` precisa no modo `stamped`. */
const stampsOf = (root: Element | null): string[] => {
	const name = themeClass(root)
	return name && genericStamp ? [genericStamp, name] : []
}

/** Põe as classes que faltam (`add` de classe presente ainda gera registro de mutação). */
const addMissing = (element: Element, names: string[]): void => {
	for (const name of names) if (!element.classList.contains(name)) element.classList.add(name)
}

/** Ancestral (inclusive) mais próximo com a classe `vars`, atravessando shadow roots. */
export const themeRoot = (element: Element | null | undefined): HTMLElement | null => {
	const selector = sel(vars)
	let node: Element | null = element ?? null
	while (node) {
		const root = node.closest<HTMLElement>(selector)
		if (root) return root
		const host = node.getRootNode()
		node = host instanceof ShadowRoot ? host.host : null
	}
	return null
}

/** A classe de tema da raiz (a que está em `themeClasses`). */
export const themeClass = (root: Element | null): string | null => {
	if (!root) return null
	for (const name of root.classList) if (THEMES.has(name)) return name
	return null
}

/**
 * Modo `stamped`: põe em `element` o carimbo genérico e a classe do tema da raiz de `ref`
 * (o elemento do componente). No modo `native` não faz nada: a classe do tema num
 * elemento interno o tornaria uma nova raiz de `@scope`.
 */
export const stamp = <T extends Element>(element: T, ref: Element | null | undefined): T => {
	if (stamped) addMissing(element, stampsOf(themeRoot(ref)))
	return element
}

/** Carimba `element` e todos os descendentes (template, DOM de biblioteca). */
export const stampTree = (element: Element, ref: Element | null | undefined): void => {
	if (!stamped) return
	const names = stampsOf(themeRoot(ref))
	if (!names.length) return
	for (const el of [element, ...element.querySelectorAll('*')]) addMissing(el, names)
}

/** `document.createElement` com o carimbo do tema de `ref`. */
export const createElement = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	ref: Element | null | undefined,
): HTMLElementTagNameMap[K] => stamp((ref?.ownerDocument ?? document).createElement(tag), ref)

/** `element.innerHTML = html` (ícone SVG do próprio runtime) com o carimbo nos elementos novos. */
export const setInnerHTML = (
	element: Element,
	html: string,
	ref: Element | null | undefined,
): void => {
	element.innerHTML = html
	if (stamped) for (const child of element.querySelectorAll('*')) stamp(child, ref)
}

/** `element.className = value` sem perder os carimbos. */
export const setClassName = (element: Element, value: string): void => {
	const kept = stamped ? [...element.classList].filter(isStampClass) : []
	element.className = value
	if (kept.length) element.classList.add(...kept)
}

/**
 * Contêiner padrão de algo que o componente insere fora do lugar (tooltip, popover, popup
 * do datepicker): a raiz do tema do elemento de origem. Sem raiz, erro — o runtime não
 * cai no `body` por conta própria.
 */
export const defaultContainer = (element: Element, component: string): HTMLElement => {
	const root = themeRoot(element)
	if (!root)
		throw new Error(
			`bootstrap-runtime: ${component} fora de qualquer raiz de tema (classe "${vars}"); ` +
				'passe a opção `container`',
		)
	return root
}

/**
 * Contêiner de um elemento flutuante (tooltip, popover, popup do datepicker) sem a opção
 * `container`. O Bootstrap usa o `<dialog>` aberto que contém a origem (para ficar na
 * camada de cima) ou o `body`. Aqui: o mais interno entre esse `<dialog>` e a raiz do
 * tema; o `body` nunca.
 */
export const floatingContainer = (
	element: Element,
	component: string,
	dialog: Element | null = element.closest('dialog[open]'),
): HTMLElement => {
	const root = themeRoot(element)
	if (dialog instanceof HTMLElement && (!root || root.contains(dialog))) return dialog
	return root ?? defaultContainer(element, component)
}

const stampObservers = new WeakMap<Element, MutationObserver>()

/**
 * Modo `stamped`: carimba `element` e tudo que aparecer dentro dele depois (DOM de uma
 * biblioteca, como o calendário do datepicker). `stopStamping` desliga.
 */
export const keepStamped = (element: Element, ref: Element | null | undefined): void => {
	if (!stamped || stampObservers.has(element)) return
	stampTree(element, ref)
	// A biblioteca também troca `className` (o vanilla-calendar-pro põe `vc` no próprio
	// contêiner): observa `class` e repõe o carimbo. Pôr a classe dispara outro registro,
	// que já encontra o carimbo e para.
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === 'attributes') {
				if (record.target instanceof Element) stamp(record.target, ref)
				continue
			}
			for (const node of record.addedNodes) if (node instanceof Element) stampTree(node, ref)
		}
	})
	observer.observe(element, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['class'],
	})
	stampObservers.set(element, observer)
}

export const stopStamping = (element: Element | null | undefined): void => {
	if (!element) return
	stampObservers.get(element)?.disconnect()
	stampObservers.delete(element)
}

/** Raiz da data API como elemento (as buscas do SelectorEngine pedem um `Element`). */
export const rootElement = (root: Document | Element): Element =>
	root instanceof Document ? root.documentElement : root

/** Roda `callback` no `load` da janela, ou já, se a página terminou de carregar. */
export const onWindowLoad = (callback: () => void): void => {
	if (document.readyState === 'complete') callback()
	else window.addEventListener('load', callback, { once: true })
}
