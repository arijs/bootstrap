// Roda dentro da página (referência e runtime). Sem módulos: script clássico.
// window.NAMES (só na página do runtime): names.json da configuração; window.THEME: tema.
;(() => {
	const names = window.NAMES ?? null
	const reverse = new Map()
	const ignored = new Set()
	if (names) {
		for (const [source, name] of Object.entries(names.classes)) reverse.set(name, source)
		for (const name of Object.values(names.themes)) ignored.add(name)
		ignored.add(names.root.vars)
		ignored.add(names.root.body)
		if (names.stamp) ignored.add(names.stamp)
		for (const name of Object.values(names.elements ?? {})) ignored.add(name)
	}
	const stamped = names?.scope === 'stamped'
	const errors = []
	window.addEventListener('error', (e) => errors.push(String(e.message)))
	window.addEventListener('unhandledrejection', (e) =>
		errors.push(String(e.reason?.message ?? e.reason)),
	)

	/** Nome final de uma classe de origem (a página da referência usa o próprio nome). */
	const name = (source) => {
		if (!names) return source
		const out = names.classes[source]
		if (out === undefined) throw new Error(`classe "${source}" não está no names.json`)
		return out
	}
	/**
	 * Classe final → nome de origem; classes de tema/raiz → null. Classe que não é final
	 * de nenhuma (a do vanilla-calendar-pro, `vc-*`) fica como está, a menos que seja um
	 * nome de origem do Bootstrap com outro nome final: aí o runtime deixou escapar um
	 * nome sem converter (`!vazou:`).
	 */
	const source = (cls) => {
		if (!names) return cls
		if (ignored.has(cls)) return null
		if (reverse.has(cls)) return reverse.get(cls)
		if (cls in names.classes) return `!vazou:${cls}`
		return cls
	}
	/** `.a .b > .c` com nomes de origem → nomes finais (só classes simples). */
	const sel = (selector) =>
		names
			? selector.replace(/\.([A-Za-z_][\w-]*)/g, (_, c) => `.${CSS.escape(name(c))}`)
			: selector

	const isRoot = (el) => names && el.classList.contains(names.root.vars)
	const themeOf = (root) =>
		[...root.classList].find((c) => Object.values(names.themes).includes(c))

	/**
	 * As classes do pacote que um elemento sob a raiz de tema `theme` leva, na ordem
	 * canônica do gerador: carimbo, tema (só no modo stamped), elemento (`el-button`).
	 */
	const own = (el, theme) => {
		const out = []
		if (names.stamp) out.push(names.stamp)
		if (stamped) out.push(theme)
		const element = names.elements?.[el.localName]
		if (element) out.push(element)
		return out
	}

	/**
	 * Marcação do usuário: o que o pacote pede de quem escreve HTML (como o `applyNames` do
	 * verificador do gerador): as classes do pacote na ordem canônica e depois as classes
	 * com os nomes finais. As raízes já vêm prontas.
	 */
	const prepare = (scope) => {
		for (const el of scope.querySelectorAll('*')) {
			el.setAttribute('data-u', '')
			if (!names || isRoot(el)) continue
			const root = el.closest(`.${CSS.escape(names.root.vars)}`)
			if (!root) continue
			const theme = themeOf(root)
			const classes = [...own(el, theme), ...[...el.classList].map(name)]
			if (classes.length) el.className = classes.join(' ')
			// Toggler com `attribute: class`: o valor é uma classe escrita pelo usuário.
			if (
				el.matches('[data-bs-toggle="toggler"]') &&
				(el.dataset.bsAttribute ?? 'class') === 'class'
			)
				el.dataset.bsValue = el.dataset.bsValue.split(/\s+/).map(name).join(' ')
		}
	}

	const STYLE = [
		'display',
		'visibility',
		'opacity',
		'position',
		'backgroundColor',
		'color',
		'overflowY',
		// o que o Bootstrap aplica por tag (reset de botão, de lista, de svg)
		'boxSizing',
		'verticalAlign',
		'fontSize',
		'borderTopLeftRadius',
		'textDecorationLine',
		'cursor',
		'paddingLeft',
	]
	const ATTRS = [
		'role',
		'aria-expanded',
		'aria-selected',
		'aria-hidden',
		'aria-pressed',
		'aria-current',
		'aria-checked',
		'aria-modal',
		'open',
		'hidden',
		'popover',
		'disabled',
		'tabindex',
		// lado escolhido pelo floating-ui (tooltip, popover, menu, submenu)
		'data-bs-placement',
	]
	const node = (el) => {
		const cs = getComputedStyle(el)
		const out = {
			tag: el.tagName.toLowerCase(),
			t: el.getAttribute('data-t') ?? undefined,
			// criado pelo JS (sem a marca da marcação do usuário)
			js: el.hasAttribute('data-u') ? undefined : true,
			cls: [...el.classList].map(source).filter(Boolean).sort().join(' '),
			attrs: Object.fromEntries(
				ATTRS.filter((a) => el.hasAttribute(a)).map((a) => [a, el.getAttribute(a)]),
			),
			vis: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
			cs: Object.fromEntries(STYLE.map((p) => [p, cs[p]])),
		}
		if (el instanceof HTMLDialogElement) {
			out.open = el.open
			out.modal = el.matches(':modal')
			if (out.modal) {
				const bd = getComputedStyle(el, '::backdrop')
				out.backdrop = { bg: bd.backgroundColor, filter: bd.backdropFilter }
			}
		}
		if (el.hasAttribute('popover')) out.popoverOpen = el.matches(':popover-open')
		return out
	}
	const tree = (el) => [
		node(el),
		...[...el.querySelectorAll('*')].filter((e) => !(e instanceof HTMLScriptElement)).map(node),
	]

	/** Raiz onde a página põe o fixture: `#root` (runtime) ou `body` (referência). */
	const host = () => document.getElementById('root') ?? document.body

	const snapshot = () => {
		const t = document.getElementById('t')
		const floating = [...host().children].filter(
			(e) => e !== t && !(e instanceof HTMLScriptElement) && e.id !== 'outside',
		)
		return { tree: t ? tree(t) : null, floating: floating.map(tree), errors: [...errors] }
	}

	/**
	 * Elementos que o runtime criou (sem `data-u`) dentro das raízes de tema: as classes do
	 * pacote têm de ser exatamente `own()` (carimbo, tema só no stamped, elemento), nessa
	 * ordem.
	 */
	const stampCheck = () => {
		if (!names) return []
		const elementClasses = new Set(Object.values(names.elements ?? {}))
		const themes = new Set(Object.values(names.themes))
		const bad = []
		for (const el of document.querySelectorAll(`.${CSS.escape(names.root.vars)} *`)) {
			if (el.hasAttribute('data-u') || el instanceof HTMLScriptElement) continue
			const root = el.closest(`.${CSS.escape(names.root.vars)}`)
			const expected = [...root.classList].find((c) => themes.has(c))
			const has = [...el.classList].filter(
				(c) => c === names.stamp || themes.has(c) || elementClasses.has(c),
			)
			const want = own(el, expected)
			const ok = has.join(' ') === want.join(' ')
			if (!ok)
				bad.push(
					`${el.localName}.${[...el.classList].map((c) => source(c) ?? c).join('.')} tem [${has}], devia [${want}]`,
				)
		}
		return bad
	}

	const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
	const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
	/** Espera as transições e animações finitas acabarem. */
	const settle = async (extra = 50) => {
		await frame()
		for (let i = 0; i < 60; i++) {
			const running = document
				.getAnimations()
				.filter(
					(a) =>
						a.playState === 'running' &&
						a.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY,
				)
			if (!running.length) break
			await sleep(50)
		}
		await sleep(extra)
		await frame()
	}

	window.H = { name, source, sel, prepare, snapshot, stampCheck, settle, sleep, errors }
})()
