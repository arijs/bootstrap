/**
 * Ajustes manuais ancorados: o que a regra automática de nomes não resolve.
 *
 * Cada ajuste diz o porquê e procura o trecho ORIGINAL exato do Bootstrap; o trecho tem de
 * aparecer uma única vez no arquivo, senão o transformador para. Arquivo substituído por
 * inteiro confere o sha256 do original. Assim, uma versão nova do Bootstrap que mexa num
 * desses pontos faz o script falhar em vez de gerar código errado.
 *
 * Os ajustes rodam ANTES da reescrita de nomes: o texto novo usa os nomes do Bootstrap
 * (`'dialog-open'`, `SELECTOR_*`), e a reescrita os troca como faz com o resto.
 *
 * `imports.theme` / `imports.names`: auxiliares de `gen/runtime/` que o texto novo usa.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPLACE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'replace')

/** Tipo da raiz da data API nas funções de util que ganham o parâmetro. */
const ROOT_TYPE = 'Document | Element'

/**
 * `.${name}, [class*=":${name}"]` de `enableDismissTrigger`: o nome é dinâmico e o
 * `[class*=…]` depende do CSS. Vira uma tabela `SELECTOR_*` por componente que usa o
 * gatilho, com as variantes responsivas que o CSS do Bootstrap tem de fato; a reescrita
 * automática troca os nomes da tabela.
 */
function dismissTargets({ sources, known }) {
	const components = []
	for (const [file, text] of sources) {
		for (const m of text.matchAll(/^enableDismissTrigger\((\w+)/gm)) {
			const name = /^const NAME = '([\w-]+)'/m.exec(text)?.[1]
			if (!name)
				throw new Error(`${file}: não achei o NAME de ${m[1]} (enableDismissTrigger)`)
			components.push(name)
		}
	}
	if (!components.length) throw new Error('nenhum enableDismissTrigger encontrado')
	const entries = components.sort().map((name) => {
		const variants = [...known.classes].filter((c) => c.includes(`:${name}`))
		const selector = variants.length ? `.${name}, [class*=":${name}"]` : `.${name}`
		return `  ${JSON.stringify(name).replace(/"/g, "'")}: '${selector.replace(/'/g, "\\'")}'`
	})
	return [
		'// bootstrap-runtime: alvo do `data-bs-dismiss` por componente; os nomes saem do módulo de nomes',
		`const SELECTOR_DISMISS_TARGET: Record<string, string> = {\n${entries.join(',\n')}\n}`,
		'',
		'interface EventActionData {',
	].join('\n')
}

export const PATCHES = [
	// ---- trava de rolagem explícita -------------------------------------------------
	{
		file: 'util/scroll-lock.ts',
		why: 'trava de rolagem só no alvo escolhido pela opção `scrollLock` (nada no <html> sem pedir)',
		sha256: '5805a33e55f320963fc5f61ed900e796f008b3fecb7837080d8be88e933f031a',
		with: 'util/scroll-lock.ts',
	},
	{
		file: 'dialog-base.ts',
		why: 'opção `scrollLock` (padrão false) decide o alvo da trava',
		edits: [
			[
				"import { lockScroll, unlockScroll } from './util/scroll-lock.js'",
				"import { lockScroll, resolveScrollLock, unlockScroll, type ScrollLockOption } from './util/scroll-lock.js'",
			],
			[
				'type DialogBaseConfig = {\n  backdrop: boolean | string\n  keyboard: boolean\n}',
				'type DialogBaseConfig = {\n  backdrop: boolean | string\n  keyboard: boolean\n  scrollLock: ScrollLockOption\n}',
			],
			[
				'      lockScroll(element, () => {',
				'      lockScroll(element, resolveScrollLock(this._config.scrollLock, element), () => {',
			],
		],
	},
	{
		file: 'dialog.ts',
		why: 'opção `scrollLock` no Dialog',
		edits: [
			[
				'  keyboard: true,\n  modal: true\n}',
				'  keyboard: true,\n  modal: true,\n  scrollLock: false\n}',
			],
			[
				"  keyboard: 'boolean',\n  modal: 'boolean'\n}",
				"  keyboard: 'boolean',\n  modal: 'boolean',\n  scrollLock: '(boolean|string|element|function|null)'\n}",
			],
		],
	},
	{
		file: 'drawer.ts',
		why: 'opção `scrollLock` no Drawer',
		edits: [
			[
				'  keyboard: true,\n  scroll: false\n}',
				'  keyboard: true,\n  scroll: false,\n  scrollLock: false\n}',
			],
			[
				"  keyboard: 'boolean',\n  scroll: 'boolean'\n}",
				"  keyboard: 'boolean',\n  scroll: 'boolean',\n  scrollLock: '(boolean|string|element|function|null)'\n}",
			],
		],
	},

	// ---- raiz do tema em vez de documentElement/body ----------------------------------
	{
		file: 'nav-overflow.ts',
		why: '`--bs-breakpoint-*` mora na raiz do tema, não no <html>; o próprio elemento herda',
		edits: [
			['getComputedStyle(document.documentElement)\n', 'getComputedStyle(this._element)\n'],
		],
	},
	{
		file: 'tooltip.ts',
		why: 'tooltip/popover vão para a raiz do tema da origem (ou o <dialog> aberto dentro dela), nunca para o body',
		imports: { theme: ['floatingContainer', 'themeRoot'] },
		edits: [
			[
				'config.container = config.container === false ? document.body : getElement(config.container)',
				// `false` continua `false`: o `_typeCheckConfig` roda depois e não aceita null
				'config.container = config.container === false ? false : getElement(config.container)',
			],
			[
				"    let { container } = this._config as TooltipConfig & { container: Element }\n    const closestDialog = this._element.closest('dialog[open]')\n    if (closestDialog && container === document.body) {\n      container = closestDialog\n    }\n",
				'    const container = (this._config as TooltipConfig & { container: Element | false }).container ||\n      floatingContainer(this._element, this.constructor.NAME)\n',
			],
			// toque no iOS: ouvintes vazios nos filhos da raiz do tema, não do body
			[
				"      for (const element of document.body.children) {\n        EventHandler.on(element, 'mouseover', noop)",
				"      for (const element of themeRoot(this._element)?.children ?? []) {\n        EventHandler.on(element, 'mouseover', noop)",
			],
			[
				"      for (const element of document.body.children) {\n        EventHandler.off(element, 'mouseover', noop)",
				"      for (const element of themeRoot(this._element)?.children ?? []) {\n        EventHandler.off(element, 'mouseover', noop)",
			],
			// o template é carimbado com o tema da origem
			[
				'this._getTemplateFactory(content).toHtml()',
				'this._getTemplateFactory(content).toHtml(this._element)',
			],
		],
	},
	{
		file: 'util/template-factory.ts',
		why: 'modo stamped: carimba os elementos do template (não o conteúdo do usuário) com o tema da origem',
		imports: { theme: ['stampTree'] },
		edits: [
			[
				"  toHtml(): HTMLElement {\n    const templateWrapper = document.createElement('div')\n    templateWrapper.innerHTML = this._maybeSanitize(this._config.template)\n",
				"  toHtml(ref?: Element | null): HTMLElement {\n    const templateWrapper = document.createElement('div')\n    templateWrapper.innerHTML = this._maybeSanitize(this._config.template)\n    for (const child of templateWrapper.children) {\n      stampTree(child, ref)\n    }\n",
			],
		],
	},
	{
		file: 'menu.ts',
		why: '`container: true` vai para a raiz do tema; o hack de toque do iOS também',
		imports: { theme: ['defaultContainer', 'themeRoot'] },
		edits: [
			[
				'return container === true ? document.body : getElement(container)',
				'return container === true ? defaultContainer(this._element, NAME) : getElement(container)',
			],
			[
				'      for (const element of document.body.children) {\n        EventHandler.on(element, EVENT_TOUCH_MOUSEOVER',
				'      for (const element of themeRoot(this._element)?.children ?? []) {\n        EventHandler.on(element, EVENT_TOUCH_MOUSEOVER',
			],
		],
	},
	{
		file: 'datepicker.ts',
		why: 'popup na raiz do tema (ou no <dialog> aberto dentro dela); modo stamped carimba o DOM do vanilla-calendar-pro',
		imports: { theme: ['floatingContainer', 'keepStamped', 'stopStamping'] },
		edits: [
			['(dialog || document.body)', 'floatingContainer(this._element, NAME, dialog)'],
			[
				'    this._calendar.init()\n',
				'    keepStamped(this._popup, this._element)\n    this._calendar.init()\n',
			],
			[
				'    this._calendar = null\n    super.dispose()',
				'    stopStamping(this._popup)\n    this._calendar = null\n    super.dispose()',
			],
		],
	},

	// ---- shadow DOM ----------------------------------------------------------------------
	{
		file: 'dom/selector-engine.ts',
		why: '`data-bs-target` resolvido no nó raiz do gatilho: dentro de um shadow root o `document` não acha o alvo',
		edits: [
			[
				'const SelectorEngine = {',
				'/** O alvo de um gatilho: no shadow root dele, se houver; senão, no documento (como o original). */\n' +
					'const findTargets = (element: Element, selector: string): HTMLElement[] => {\n' +
					'  const root = element.getRootNode()\n' +
					'  return root instanceof ShadowRoot ? [...root.querySelectorAll<HTMLElement>(selector)] : SelectorEngine.find(selector)\n' +
					'}\n\n' +
					'const SelectorEngine = {',
			],
			[
				'      return SelectorEngine.findOne(selector) ? selector : null',
				'      return findTargets(element, selector).length ? selector : null',
			],
			[
				'    return selector ? SelectorEngine.findOne(selector) : null',
				'    return selector ? findTargets(element, selector)[0] ?? null : null',
			],
			[
				'    return selector ? SelectorEngine.find(selector) : []',
				'    return selector ? findTargets(element, selector) : []',
			],
		],
	},

	// ---- data API explícita: raiz por parâmetro ------------------------------------------
	{
		file: 'util/component-functions.ts',
		why: 'data API registrada numa raiz (`enableDataApi(raiz)`), não no document; alvo do dismiss por tabela',
		imports: { theme: ['rootElement'] },
		edits: [
			['\ninterface EventActionData {', (ctx) => `\n${dismissTargets(ctx)}`],
			[
				"const enableDismissTrigger = (component: typeof BaseComponent, method = 'hide'): void => {",
				`const enableDismissTrigger = (root: ${ROOT_TYPE}, component: typeof BaseComponent, method = 'hide'): void => {`,
			],
			['  EventHandler.on(document, clickEvent, ', '  EventHandler.on(root, clickEvent, '],
			['this.closest(`.${name}, [class*=":${name}"]`)', 'this.closest(dismissTarget(name))'],
			[
				'const eventActionOnPlugin = (Plugin: typeof BaseComponent, ',
				`const eventActionOnPlugin = (root: ${ROOT_TYPE}, Plugin: typeof BaseComponent, `,
			],
			[
				'  eventAction(`${onEvent}.${Plugin.NAME}`, ',
				'  eventAction(root, `${onEvent}.${Plugin.NAME}`, ',
			],
			[
				'const eventAction = (onEvent: string, ',
				`const dismissTarget = (name: string): string => {\n  const selector = SELECTOR_DISMISS_TARGET[name]\n  if (selector === undefined) {\n    throw new Error(\`bootstrap-runtime: \${name} sem alvo de dismiss em SELECTOR_DISMISS_TARGET\`)\n  }\n\n  return selector\n}\n\nconst eventAction = (root: ${ROOT_TYPE}, onEvent: string, `,
			],
			[
				'  EventHandler.on(document, onEvent, selector, ',
				'  EventHandler.on(root, onEvent, selector, ',
			],
			[
				'selector ? SelectorEngine.find(selector) : [this as HTMLElement]',
				'selector ? SelectorEngine.find(selector, rootElement(root)) : [this as HTMLElement]',
			],
		],
	},
	{
		file: 'util/hash-target.ts',
		why: 'cada raiz da data API só abre o alvo do hash que estiver dentro dela',
		imports: { theme: ['rootElement'] },
		edits: [
			[
				'const enableHashTarget = (namespace: string, handler: HashTargetHandler): void => {',
				`const enableHashTarget = (root: ${ROOT_TYPE}, namespace: string, handler: HashTargetHandler): void => {`,
			],
			[
				'    if (!element || !handler.matches(element)) {',
				'    if (!element || !rootElement(root).contains(element) || !handler.matches(element)) {',
			],
		],
	},
]

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/**
 * Aplica os ajustes em `sources` (Map arquivo → texto). Devolve os textos novos, os erros
 * e os auxiliares que cada arquivo passa a importar.
 */
export function applyPatches(sources, { known }) {
	const patched = new Map(sources)
	const errors = []
	const imports = new Map()
	for (const patch of PATCHES) {
		const original = patched.get(patch.file)
		if (original === undefined) {
			errors.push(`${patch.file}: arquivo do ajuste não existe mais (${patch.why})`)
			continue
		}
		if (patch.with) {
			if (sha256(original) !== patch.sha256) {
				errors.push(
					`${patch.file}: o original mudou (sha256 ${sha256(original)}); revise transform/replace/${patch.with} ` +
						`contra o fonte novo e atualize o hash (${patch.why})`,
				)
				continue
			}
			patched.set(patch.file, readFileSync(path.join(REPLACE, patch.with), 'utf8'))
		} else {
			let text = original
			for (const [find, replacement] of patch.edits) {
				const count = text.split(find).length - 1
				if (count !== 1) {
					errors.push(
						`${patch.file}: âncora encontrada ${count} vez(es), esperava 1 (${patch.why})\n    ${find.replace(/\n/g, '⏎').slice(0, 140)}`,
					)
					continue
				}
				let value
				try {
					value =
						typeof replacement === 'function'
							? replacement({ sources, known })
							: replacement
				} catch (e) {
					errors.push(`${patch.file}: ${e.message} (${patch.why})`)
					continue
				}
				text = text.replace(find, () => value)
			}
			patched.set(patch.file, text)
		}
		if (patch.imports) {
			const entry = imports.get(patch.file) ?? { names: new Set(), theme: new Set() }
			for (const name of patch.imports.theme ?? []) entry.theme.add(name)
			for (const name of patch.imports.names ?? []) entry.names.add(name)
			imports.set(patch.file, entry)
		}
	}
	return { patched, errors, imports }
}
