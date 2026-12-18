/**
 * Testes de navegador que não cabem na comparação passo a passo de `scenarios.mjs`:
 *
 * - compensação da barra de rolagem da trava (barras de verdade, LTR e RTL), comparada com
 *   o Bootstrap original no alvo página;
 * - ajuste de toque do iOS (ouvintes `mouseover` vazios nos filhos da raiz do tema, não do
 *   `body`);
 * - shadow DOM: tema dentro de um shadow root e componente num shadow root dentro de um tema;
 * - `data-bs-hash` só na raiz em que a data API foi ligada;
 * - tag que só um tema do Bootswatch estiliza (o `footer` do litera) num elemento que o
 *   runtime cria.
 *
 * Cada função recebe o contexto de `browser.mjs` (navegadores, servidor, montadores de página).
 */

import { knownNames } from '../transform/known.mjs'

const near = (a, b) => Math.abs(a - b) < 0.6

// ---- barra de rolagem ---------------------------------------------------------------------

/**
 * Trava com barras de rolagem de verdade. Abrir o diálogo não pode mover o conteúdo: a
 * largura da barra que some volta como padding no alvo (e margem no conteúdo fixo, se o
 * alvo é a página). No alvo página o resultado tem de ser o do Bootstrap original.
 */
async function scrollbarTest(ctx, config, report) {
	const { scrollbarBrowser: browser, base, open, runtimePage, referencePage, rootTag } = ctx
	const names = ctx.loadNames(config)
	const problems = []
	const markup = `<div class="fixed-top" data-t="fixed" style="height: 30px">fixo</div>
		<div data-t="probe" style="height: 20px; margin-top: 40px">sonda</div>
		<dialog class="dialog" id="dpage" data-bs-scroll-lock="true" data-t="dpage"><div class="dialog-body">x</div></dialog>
		<dialog class="dialog" id="dbox" data-bs-scroll-lock="#scroller" data-t="dbox"><div class="dialog-body">y</div></dialog>
		<div id="scroller" data-t="scroller" style="height: 100px; overflow: auto; padding: 0 3px"><div data-t="inner" style="height: 400px">dentro</div></div>
		<div style="height: 3000px"></div>`
	const measure = (page) =>
		page.evaluate(() => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			const rect = (el) => {
				const b = el.getBoundingClientRect()
				return { left: b.left, width: b.width }
			}
			const html = document.documentElement
			const cs = (el) => getComputedStyle(el)
			const scroller = $('scroller')
			return {
				bar: innerWidth - html.clientWidth,
				scrollerBar: scroller.offsetWidth - scroller.clientWidth,
				probe: rect($('probe')),
				fixed: rect($('fixed')),
				inner: rect($('inner')),
				htmlPad: [cs(html).paddingLeft, cs(html).paddingRight],
				fixedMargin: [cs($('fixed')).marginLeft, cs($('fixed')).marginRight],
				scrollerPad: [cs(scroller).paddingLeft, cs(scroller).paddingRight],
				style: {
					html: html.style.cssText,
					fixed: $('fixed').style.cssText,
					scroller: scroller.style.cssText,
				},
			}
		})
	const show = (page, id) =>
		page.evaluate(async (id) => {
			await B.Dialog.getOrCreateInstance(document.getElementById(id)).show()
			await H.settle(100)
		}, id)
	const hide = (page, id) =>
		page.evaluate(async (id) => {
			await B.Dialog.getInstance(document.getElementById(id)).hide()
			await H.settle(100)
		}, id)
	const same = (label, a, b) => {
		for (const k of ['probe', 'fixed', 'inner'])
			if (!near(a[k].left, b[k].left) || !near(a[k].width, b[k].width))
				problems.push(
					`${label}: ${k} mudou de ${JSON.stringify(a[k])} para ${JSON.stringify(b[k])}`,
				)
	}

	for (const dir of ['ltr', 'rtl']) {
		// referência: o Bootstrap original trava sempre a página
		const ref = await open(browser, base + referencePage(markup, { dir }))
		await show(ref.page, 'dpage')
		const refLocked = await measure(ref.page)
		await ref.page.close()

		const run = await open(
			browser,
			base +
				runtimePage(config, rootTag(names, 'bootstrap', markup, { id: 'root' }), { dir }),
		)
		const { page, errors } = run
		const before = await measure(page)
		if (!(before.bar > 0) || !(before.scrollerBar > 0)) {
			problems.push(
				`${dir}: sem barra de rolagem (página ${before.bar}px, elemento ${before.scrollerBar}px); o teste não exercita nada`,
			)
			await page.close()
			continue
		}
		// alvo página
		await show(page, 'dpage')
		const locked = await measure(page)
		same(`${dir} página`, before, locked)
		const side = (pair) => pair.map((v) => Number.parseFloat(v))
		const padded = side(locked.htmlPad).some((v) => near(v, before.bar))
		if (!padded)
			problems.push(
				`${dir} página: padding do <html> ${locked.htmlPad}, esperava ${before.bar}px num dos lados`,
			)
		if (JSON.stringify(locked.htmlPad) !== JSON.stringify(refLocked.htmlPad))
			problems.push(
				`${dir} página: padding do <html> ${locked.htmlPad}, o original dá ${refLocked.htmlPad}`,
			)
		if (JSON.stringify(locked.fixedMargin) !== JSON.stringify(refLocked.fixedMargin))
			problems.push(
				`${dir} página: margem do .fixed-top ${locked.fixedMargin}, o original dá ${refLocked.fixedMargin}`,
			)
		if (locked.style.scroller !== before.style.scroller)
			problems.push(`${dir} página: mexeu no #scroller`)
		await hide(page, 'dpage')
		const after = await measure(page)
		if (JSON.stringify(after.style) !== JSON.stringify(before.style))
			problems.push(`${dir} página: não voltou ${JSON.stringify(after.style)}`)
		// alvo elemento
		await show(page, 'dbox')
		const boxed = await measure(page)
		same(`${dir} elemento`, before, boxed)
		const grew = side(boxed.scrollerPad).map((v, i) => v - side(before.scrollerPad)[i])
		const want = dir === 'rtl' ? [before.scrollerBar, 0] : [0, before.scrollerBar]
		if (!near(grew[0], want[0]) || !near(grew[1], want[1]))
			problems.push(`${dir} elemento: padding cresceu ${grew}, esperava ${want}`)
		if (boxed.style.html !== before.style.html || boxed.style.fixed !== before.style.fixed)
			problems.push(`${dir} elemento: mexeu na página`)
		await hide(page, 'dbox')
		const after2 = await measure(page)
		if (JSON.stringify(after2.style) !== JSON.stringify(before.style))
			problems.push(`${dir} elemento: não voltou ${JSON.stringify(after2.style)}`)
		if (errors.length) problems.push(`${dir}: erros ${errors.join(' | ')}`)
		await page.close()
	}
	const test = `${config} · scrollLock com barra de rolagem de verdade (página e elemento, LTR e RTL)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
}

// ---- ajuste de toque do iOS ---------------------------------------------------------------

/** Registra quem recebe ouvintes de `mouseover` (o ajuste do iOS põe um vazio em cada filho). */
const SPY = `(() => {
	window.__mo = []
	const add = EventTarget.prototype.addEventListener
	const remove = EventTarget.prototype.removeEventListener
	EventTarget.prototype.addEventListener = function (type, ...rest) {
		if (type === 'mouseover') window.__mo.push(['+', this])
		return add.call(this, type, ...rest)
	}
	EventTarget.prototype.removeEventListener = function (type, ...rest) {
		if (type === 'mouseover') window.__mo.push(['-', this])
		return remove.call(this, type, ...rest)
	}
})()`

/**
 * Com tela de toque, menu e tooltip põem um `mouseover` vazio nos filhos do `body` (no
 * original) para o iOS repassar cliques. No runtime: nos filhos da raiz do tema, e nada
 * nos filhos do `body`. Ao fechar, os mesmos saem.
 */
async function touchHackTest(ctx, config, report) {
	const { browser, base, open, runtimePage, referencePage, rootTag } = ctx
	const names = ctx.loadNames(config)
	const markup = `<div class="d-inline-block"><button type="button" class="btn" data-bs-toggle="menu" aria-expanded="false" data-t="tg">Menu</button>
		<div class="menu" data-t="m"><button type="button" class="menu-item">Ação</button></div></div>
		<button type="button" class="btn m-5" data-bs-title="Dica" data-t="tip">Dica</button>`
	const exercise = (page) =>
		page.evaluate(async () => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			const root = document.getElementById('root') ?? document.body
			const count = (sign, parent) =>
				new Set(
					window.__mo
						.filter(([s, el]) => s === sign && el.parentElement === parent)
						.map(([, el]) => el),
				).size
			const out = {}
			for (const [name, open, close] of [
				[
					'menu',
					() => B.Menu.getOrCreateInstance($('tg')).show(),
					() => B.Menu.getInstance($('tg')).hide(),
				],
				[
					'tooltip',
					() => B.Tooltip.getOrCreateInstance($('tip')).show(),
					() => B.Tooltip.getInstance($('tip')).hide(),
				],
			]) {
				window.__mo = []
				await open()
				await H.settle(100)
				const added = {
					root: count('+', root),
					body: count('+', document.body),
					rootChildren: root.children.length,
					bodyChildren: document.body.children.length,
				}
				window.__mo = []
				await close()
				await H.settle(100)
				out[name] = {
					...added,
					removedRoot: count('-', root),
					removedBody: count('-', document.body),
				}
			}
			return out
		})
	const problems = []
	const ref = await open(browser, base + referencePage(markup), { touch: true, init: SPY })
	const refOut = await exercise(ref.page)
	await ref.page.close()
	for (const [name, r] of Object.entries(refOut))
		if (r.body === 0 || r.body !== r.bodyChildren)
			problems.push(
				`original, ${name}: o ajuste não rodou (${JSON.stringify(r)}); a emulação de toque não pegou`,
			)
	const run = await open(
		browser,
		base +
			runtimePage(
				config,
				rootTag(names, 'bootstrap', markup, { id: 'root' }) + '<p>fora</p>',
			),
		{ touch: true, init: SPY },
	)
	const out = await exercise(run.page)
	for (const [name, r] of Object.entries(out)) {
		if (r.root === 0 || r.root !== r.rootChildren)
			problems.push(
				`${name}: ouvintes em ${r.root} de ${r.rootChildren} filhos da raiz do tema`,
			)
		// o próprio `#root` é filho do body; não pode receber
		if (r.body !== 0) problems.push(`${name}: ${r.body} filho(s) do body receberam o ouvinte`)
		// ao fechar, o original tira dos filhos que restam (o tooltip já saiu do contêiner):
		// o runtime tem de deixar o mesmo saldo na raiz que o original deixa no body
		const left = r.root - r.removedRoot
		const refLeft = refOut[name].body - refOut[name].removedBody
		if (left !== refLeft)
			problems.push(
				`${name}: fechou e deixou ${left} ouvinte(s) na raiz; o original deixa ${refLeft} no body`,
			)
	}
	if (run.errors.length) problems.push(`erros: ${run.errors.join(' | ')}`)
	await run.page.close()
	const test = `${config} · ajuste de toque do iOS nos filhos da raiz do tema (menu, tooltip)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
}

// ---- shadow DOM ---------------------------------------------------------------------------

/**
 * (a) Tema inteiro dentro de um shadow root, com o CSS lá dentro e `enableDataApi(raiz)`:
 *     collapse pela data API, tooltip por hover, inserido na raiz de dentro do shadow root
 *     e com as cores do tema.
 * (b) Componente num shadow root dentro de um tema da página: a raiz do tema é achada
 *     atravessando o host; o tooltip vai para ela, com as cores dela.
 */
async function shadowDomTest(ctx, config, report) {
	const { browser, base, open, runtimePage, rootTag } = ctx
	const names = ctx.loadNames(config)
	const links = ['base/all', 'themes/flatly']
		.map((f) => `<link rel="stylesheet" href="/test/.cache/${config}/${f}.css">`)
		.join('')
	const sample = (t) =>
		`<div class="tooltip show" style="position: static"><div class="tooltip-inner" data-t="${t}">x</div></div>`
	const inner = rootTag(
		names,
		'flatly',
		`<button type="button" class="btn m-5" data-bs-toggle="tooltip" data-bs-title="Dentro" data-t="tip-in">Dica</button>
		<button type="button" class="btn" data-bs-toggle="collapse" data-bs-target="#c-in" aria-expanded="false" data-t="tg-in">Abrir</button>
		<div class="collapse" id="c-in" data-t="c-in">Conteúdo</div>${sample('sample-in')}`,
		{ id: 'inner' },
	)
	const body =
		rootTag(names, 'darkly', `<div id="host-out" class="m-5"></div>${sample('sample-out')}`, {
			id: 'outer',
		}) + '<div id="host-in"></div>'
	const { page, errors } = await open(
		browser,
		base + runtimePage(config, body, { themes: ['bootstrap', 'darkly', 'flatly'] }),
	)
	await page.evaluate(
		async ({ links, inner }) => {
			const sr = document.getElementById('host-in').attachShadow({ mode: 'open' })
			sr.innerHTML = links + inner
			await Promise.all(
				[...sr.querySelectorAll('link')].map(
					(l) =>
						l.sheet ||
						new Promise((r) => l.addEventListener('load', r, { once: true })),
				),
			)
			H.prepare(sr)
			B.enableDataApi(sr.getElementById('inner'))
			const out = document.getElementById('host-out').attachShadow({ mode: 'open' })
			out.innerHTML = '<button type="button" id="tip-out">Dica de fora</button>'
			await H.settle(100)
		},
		{ links, inner },
	)
	const problems = []
	// (a) data API dentro do shadow root
	await page.click('[data-t="tg-in"]')
	await page.evaluate(() => H.settle(300))
	await page.hover('[data-t="tip-in"]')
	await page.evaluate(() => H.settle(300))
	const a = await page.evaluate(() => {
		const sr = document.getElementById('host-in').shadowRoot
		const $ = (t) => sr.querySelector(`[data-t="${t}"]`)
		const tip = sr.getElementById($('tip-in').getAttribute('aria-describedby'))
		return {
			collapse: $('c-in').classList.contains(H.name('show')),
			tipParent: tip?.parentElement?.id ?? null,
			tipClasses: tip ? [...tip.classList] : [],
			bg: tip && getComputedStyle(tip.querySelector(H.sel('.tooltip-inner'))).backgroundColor,
			want: getComputedStyle($('sample-in')).backgroundColor,
		}
	})
	if (!a.collapse) problems.push('(a) collapse no shadow root não abriu pela data API')
	if (a.tipParent !== 'inner')
		problems.push(`(a) tooltip em #${a.tipParent}, esperava a raiz dentro do shadow root`)
	if (a.bg !== a.want) problems.push(`(a) tooltip com fundo ${a.bg}, o tema dá ${a.want}`)
	if (a.want === 'rgba(0, 0, 0, 0)') problems.push('(a) o CSS não carregou no shadow root')
	// (b) componente num shadow root dentro do tema da página
	const b = await page.evaluate(async () => {
		const button = document.getElementById('host-out').shadowRoot.getElementById('tip-out')
		const t = new B.Tooltip(button, { title: 'Fora' })
		await t.show()
		await H.settle(300)
		const tip = document.getElementById(button.getAttribute('aria-describedby'))
		return {
			tipParent: tip?.parentElement?.id ?? null,
			bg: tip && getComputedStyle(tip.querySelector(H.sel('.tooltip-inner'))).backgroundColor,
			want: getComputedStyle(document.querySelector('[data-t="sample-out"]')).backgroundColor,
		}
	})
	if (b.tipParent !== 'outer')
		problems.push(`(b) tooltip em #${b.tipParent}, esperava #outer (atravessando o host)`)
	if (b.bg !== b.want) problems.push(`(b) tooltip com fundo ${b.bg}, o tema dá ${b.want}`)
	if (a.want === b.want) problems.push('os dois temas dão o mesmo fundo; o teste não distingue')
	// carimbo do que o runtime criou dentro do shadow root
	if (names.stamp && !a.tipClasses.includes(names.stamp))
		problems.push('(a) tooltip sem o carimbo')
	if (names.scope === 'stamped' && !a.tipClasses.includes(names.themes.flatly))
		problems.push('(a) tooltip sem a classe do tema (stamped)')
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	await page.close()
	const test = `${config} · shadow DOM (tema dentro do shadow root; componente no shadow root de um tema)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
}

// ---- data-bs-hash por raiz -----------------------------------------------------------------

/** `enableDataApi(raiz)`: o hash só abre alvos dentro da raiz ligada. */
async function hashRootTest(ctx, config, report) {
	const { browser, base, open, runtimePage, rootTag } = ctx
	const names = ctx.loadNames(config)
	const block = (k) =>
		`<div class="collapse" id="h${k}" data-bs-hash data-t="c-${k}">Conteúdo ${k}</div><a href="#h${k}">link</a>`
	const body =
		rootTag(names, 'bootstrap', block('a'), { id: 'ra' }) +
		rootTag(names, 'bootstrap', block('b'), { id: 'rb' })
	const url =
		base +
		runtimePage(config, body, { enable: "BSR.enableDataApi(document.getElementById('ra'))" }) +
		'#hb'
	const { page, errors } = await open(browser, url)
	const shown = () =>
		page.evaluate(() =>
			['a', 'b'].map((k) =>
				document.querySelector(`[data-t="c-${k}"]`).classList.contains(H.name('show')),
			),
		)
	const problems = []
	const atLoad = await shown()
	if (atLoad[1]) problems.push('#hb (fora da raiz ligada) abriu na carga')
	await page.evaluate(async () => {
		location.hash = '#ha'
		await H.settle(400)
	})
	const afterA = await shown()
	if (!afterA[0]) problems.push('#ha (dentro da raiz ligada) não abriu no hashchange')
	await page.evaluate(async () => {
		location.hash = '#hb'
		await H.settle(400)
	})
	const afterB = await shown()
	if (afterB[1]) problems.push('#hb abriu no hashchange')
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	await page.close()
	const test = `${config} · data-bs-hash só na raiz ligada por enableDataApi(raiz)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
}

// ---- tag que só um tema estiliza -------------------------------------------------------------

/**
 * O litera estiliza `footer`, que o `bootstrap.css` não estiliza. Um `<footer>` no
 * template do tooltip (o runtime cria) tem de receber a classe de elemento e o estilo do
 * tema, como um `<footer>` escrito na página.
 */
async function themeOnlyTagTest(ctx, config, report) {
	const { browser, base, open, runtimePage, rootTag } = ctx
	const names = ctx.loadNames(config)
	const problems = []
	if (knownNames().tags.has('footer'))
		problems.push('o bootstrap.css passou a estilizar footer; escolha outra tag para o teste')
	const footerClass = names.elements?.footer
	if (!footerClass) problems.push('names.json sem elements.footer (o litera está no build?)')
	const body = rootTag(
		names,
		'litera',
		'<button type="button" class="btn m-5" data-t="b">Dica</button><footer data-t="sample">rodapé</footer><p data-t="p">texto</p>',
		{ id: 'root' },
	)
	const { page, errors } = await open(
		browser,
		base + runtimePage(config, body, { theme: 'litera' }),
	)
	const tooltip = names.classes.tooltip
	const template = `<div class="${tooltip}" role="tooltip"><div class="${names.classes['tooltip-arrow']}"></div><div class="${names.classes['tooltip-inner']}"></div><footer>rodapé</footer></div>`
	const r = await page.evaluate(async (template) => {
		const $ = (t) => document.querySelector(`[data-t="${t}"]`)
		const t = new B.Tooltip($('b'), { title: 'x', template, sanitize: false })
		await t.show()
		await H.settle(200)
		const tip = document.getElementById($('b').getAttribute('aria-describedby'))
		const footer = tip?.querySelector('footer')
		return {
			classes: footer ? [...footer.classList] : null,
			size: footer && getComputedStyle(footer).fontSize,
			want: getComputedStyle($('sample')).fontSize,
			plain: getComputedStyle($('p')).fontSize,
		}
	}, template)
	if (!r.classes) problems.push('o tooltip não tem o footer do template')
	else if (footerClass && !r.classes.includes(footerClass))
		problems.push(`footer criado sem a classe de elemento: [${r.classes}]`)
	if (r.size !== r.want) problems.push(`footer criado com fonte ${r.size}, o tema dá ${r.want}`)
	if (r.want === r.plain)
		problems.push(`o litera não muda a fonte do footer (${r.want}); o teste não distingue`)
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	await page.close()
	const test = `${config} · tag que só o tema estiliza (footer do litera) em elemento criado pelo runtime`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
}

export const EXTRA_TESTS = [
	['scrollLock com barra de rolagem', scrollbarTest],
	['ajuste de toque do iOS', touchHackTest],
	['shadow DOM', shadowDomTest],
	['data-bs-hash por raiz', hashRootTest],
	['tag que só o tema estiliza', themeOnlyTagTest],
]
