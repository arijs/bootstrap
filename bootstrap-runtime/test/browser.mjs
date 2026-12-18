/**
 * Testes no Chromium (Playwright), para cada configuração de `prepare.mjs`:
 *
 * 1. cenários de `scenarios.mjs` comparados com o Bootstrap 6 original;
 * 2. elementos criados pelo runtime: `stamp`, tema (só stamped) e classe de elemento, nessa ordem;
 * 3. dois temas e um tema aninhado: tooltip, popover e menu usam o tema de dentro;
 * 4. trava de rolagem explícita (`scrollLock`);
 * 5. `enableDataApi(raiz)`: só a raiz, idempotente; importar não registra nada;
 * 6. tooltip fora de qualquer tema: erro claro;
 * 7. `extra.mjs`: barra de rolagem, ajuste do iOS, shadow DOM, `data-bs-hash` com duas raízes e
 *    tag estilizada só pelo tema.
 */

import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'

// `require`, não `import`: acha o Playwright instalado no sistema (NODE_PATH/global) além
// do node_modules local. Os testes não fixam versão do Playwright nem do Chromium.
const { chromium } = createRequire(import.meta.url)('playwright')

import { EXTRA_TESTS } from './extra.mjs'

import { CACHE, ROOT, THEMES } from './prepare.mjs'
import { SCENARIOS } from './scenarios.mjs'

const TYPES = {
	'.js': 'text/javascript',
	'.mjs': 'text/javascript',
	'.css': 'text/css',
	'.html': 'text/html',
	'.json': 'application/json',
}
const pages = new Map()

function serve() {
	const server = createServer((req, res) => {
		const url = new URL(req.url, 'http://x')
		if (url.pathname.startsWith('/__page/')) {
			res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
			res.end(pages.get(url.pathname.slice(8)))
			return
		}
		const file = path.join(ROOT, decodeURIComponent(url.pathname))
		if (!file.startsWith(ROOT) || !existsSync(file)) {
			res.writeHead(404)
			res.end()
			return
		}
		res.writeHead(200, {
			'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
		})
		createReadStream(file).pipe(res)
	})
	return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

let pageId = 0
const register = (html) => {
	const id = `p${++pageId}`
	pages.set(id, html)
	return `/__page/${id}`
}

/** Cenários repetidos com o runtime que lê os nomes de globalThis.BOOTSWATCH_NAMES. */
const GLOBAL_NAMES_SCENARIOS = [
	'collapse: abrir e fechar',
	'tooltip: hover e saída',
	'datepicker: em linha (DOM do vanilla-calendar-pro)',
	'nav-overflow: itens que não cabem vão para o menu',
]

const HARNESS = '<script src="/test/harness.js"></script>'
const OUTSIDE = '<button type="button" id="outside" data-t="out">fora</button>'

/** Página do Bootstrap original. */
function referencePage(markup, { dir = 'ltr' } = {}) {
	return register(`<!doctype html><html lang="pt-BR" dir="${dir}"><head><meta charset="utf-8">
<link rel="stylesheet" href="/node_modules/bootstrap/dist/css/bootstrap.css"></head><body>
<div id="t">${markup}</div>${OUTSIDE}
${HARNESS}<script>H.prepare(document.body)</script>
<script type="module">import * as B from '/node_modules/bootstrap/dist/js/bootstrap.bundle.js'; window.B = B</script>
</body></html>`)
}

/** Raiz de tema com os nomes da configuração (no modo carimbado, também o carimbo). */
const rootTag = (names, theme, inner, { id = '', attrs = '' } = {}) =>
	`<div ${id ? `id="${id}" ` : ''}class="${names.stamp ? `${names.stamp} ` : ''}${names.themes[theme]} ${names.root.vars} ${names.root.body}"${
		theme === 'darkly' ? ' data-bs-theme="dark"' : ''
	} ${attrs}>${inner}</div>`

/** O CSS de uma configuração: a base comum e o de cada tema. */
const styles = (config, themes) =>
	['base/all', ...themes.map((t) => `themes/${t}`)]
		.map((f) => `<link rel="stylesheet" href="/test/.cache/${config}/${f}.css">`)
		.join('\n')

/** Página do runtime numa configuração; `body` é o HTML dentro de <body>. */
function runtimePage(
	config,
	body,
	{
		theme = 'bootstrap',
		themes = [theme],
		enable = 'BSR.enableDataApi()',
		runtime = 'runtime.js',
		dir = 'ltr',
	} = {},
) {
	const names = loadNames(config)
	return register(`<!doctype html><html lang="pt-BR" dir="${dir}"><head><meta charset="utf-8">
${styles(config, themes)}
<style>body { margin: 0 }</style></head><body>
${body}
<script>window.NAMES = ${JSON.stringify(names)}</script>${HARNESS}
<script>H.prepare(document.body)</script>
${runtime === 'runtime-global.js' ? '<script>window.BOOTSWATCH_NAMES = NAMES</script>' : ''}
<script src="/test/.cache/${config}/${runtime}"></script>
<script>window.B = BSR; ${enable}</script>
</body></html>`)
}

const namesCache = new Map()
function loadNames(config) {
	if (!namesCache.has(config))
		namesCache.set(
			config,
			JSON.parse(readFileSync(path.join(CACHE, config, 'names.json'), 'utf8')),
		)
	return namesCache.get(config)
}

/** Classes da marcação que não existem no names.json (fixture errado). */
function unknownClasses(html, names) {
	const out = new Set()
	for (const m of html.matchAll(/class="([^"]*)"/g))
		for (const c of m[1].split(/\s+/).filter(Boolean)) if (!(c in names.classes)) out.add(c)
	return [...out]
}

/**
 * Abre `url` num contexto próprio. `touch`: tela de toque (o Bootstrap liga o swipe e o
 * ajuste de toque do iOS); `init`: script que roda antes da página.
 */
async function open(browser, url, { touch = false, init = null } = {}) {
	const context = await browser.newContext({
		viewport: { width: 1000, height: 700 },
		hasTouch: touch,
	})
	if (init) await context.addInitScript(init)
	const page = await context.newPage()
	page.on('close', () => context.close().catch(() => {}))
	const errors = []
	const consoleLines = []
	page.on('pageerror', (e) => errors.push(e.message))
	page.on('console', (m) => consoleLines.push(m.text()))
	await page.goto(url)
	try {
		await page.waitForFunction(() => window.B && document.readyState === 'complete', null, {
			timeout: 10000,
		})
	} catch {
		throw new Error(
			`a página não carregou o runtime: ${[...errors, ...consoleLines].join(' | ') || 'sem erro no console'}`,
		)
	}
	await page.evaluate(() => H.settle(100))
	return { page, errors }
}

async function step(page, s) {
	const at = (t) => `[data-t="${t}"]`
	if (s.click) await page.click(at(s.click))
	else if (s.hover) await page.hover(at(s.hover))
	else if (s.focus) await page.focus(at(s.focus))
	else if (s.type) await page.locator(at(s.type[0])).pressSequentially(s.type[1])
	else if (s.press) await page.keyboard.press(s.press)
	else if (s.move) await page.mouse.move(...s.move)
	else if (s.clickAt) await page.mouse.click(...s.clickAt)
	else if (s.viewport) await page.setViewportSize({ width: s.viewport[0], height: s.viewport[1] })
	else if (s.swipe) await swipe(page, at(s.swipe[0]), s.swipe[1])
	else if (s.drag) await drag(page, at(s.drag[0]), s.drag[1])
	else if (s.until)
		await page.waitForFunction(
			(code) => {
				const $ = (t) => document.querySelector(`[data-t="${t}"]`)
				return new Function('B', '$', `return (${code})`)(window.B, $)
			},
			s.until,
			{ timeout: 10000, polling: 'raf' },
		)
	else if (s.js)
		await page.evaluate((code) => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			return new Function('B', '$', code)(window.B, $)
		}, s.js)
	await page.evaluate((ms) => H.settle(ms), s.wait ?? 50)
}

/**
 * Gesto de toque horizontal de `dx` px no meio do elemento: pointerdown/move/up com
 * `pointerType: 'touch'`, como o navegador gera num toque (o Swipe do Bootstrap ouve
 * pointer events quando existem).
 */
async function swipe(page, selector, dx) {
	await page.evaluate(
		async ({ selector, dx }) => {
			const el = document.querySelector(selector)
			const r = el.getBoundingClientRect()
			const y = r.top + r.height / 2
			const x0 = r.left + r.width / 2 - dx / 2
			const fire = (type, x) =>
				el.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						pointerId: 7,
						pointerType: 'touch',
						isPrimary: true,
						clientX: x,
						clientY: y,
					}),
				)
			fire('pointerdown', x0)
			for (let i = 1; i <= 5; i++) {
				fire('pointermove', x0 + (dx * i) / 5)
				await new Promise((r) => requestAnimationFrame(r))
			}
			fire('pointerup', x0 + dx)
		},
		{ selector, dx },
	)
}

/**
 * Rolagem horizontal de `dx` px no elemento, por um gesto sintetizado pelo Chromium (CDP).
 * O carousel do Bootstrap 6 não move slides por toque: quem rola é o navegador, e ele
 * sincroniza o slide ativo pela rolagem. O gesto de origem `touch` não rola um elemento
 * interno no Chromium headless; o de origem `mouse` (roda) rola, e é o que se usa aqui. O
 * toque em si (o `pointerdown`, que para o autoplay) vem do passo `swipe`.
 */
async function drag(page, selector, dx) {
	const box = await page.locator(selector).boundingBox()
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Input.synthesizeScrollGesture', {
		x: Math.round(box.x + box.width / 2),
		y: Math.round(box.y + box.height / 2),
		xDistance: dx,
		yDistance: 0,
		gestureSourceType: 'mouse',
		speed: 800,
		preventFling: true,
	})
	await cdp.detach()
}

/** Primeiras diferenças entre dois retratos, como caminhos legíveis. */
function diff(a, b, where = '', out = []) {
	if (out.length >= 8) return out
	if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
		if (a !== b)
			out.push(`${where}: original=${JSON.stringify(a)} runtime=${JSON.stringify(b)}`)
		return out
	}
	const keys = new Set([...Object.keys(a), ...Object.keys(b)])
	for (const k of keys) {
		const label =
			Array.isArray(a) && a[k]?.tag
				? `${where}[${k}]<${a[k].tag}${a[k].t ? ` t=${a[k].t}` : ''} .${a[k].cls}>`
				: `${where}.${k}`
		diff(a[k], b[k], label, out)
	}
	return out
}

export async function runBrowser({ configs, report }) {
	const server = await serve()
	const base = `http://127.0.0.1:${server.address().port}`
	const browser = await chromium.launch()
	// Barras de rolagem de verdade: o Playwright esconde por padrão (`--hide-scrollbars`),
	// e aí não há largura de barra a compensar.
	const scrollbarBrowser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
	const ctx = {
		browser,
		scrollbarBrowser,
		base,
		open,
		step,
		referencePage,
		runtimePage,
		rootTag,
		loadNames,
	}
	try {
		// referência: uma vez por cenário
		const reference = new Map()
		for (const sc of SCENARIOS) {
			let opened
			try {
				opened = await open(
					browser,
					base + referencePage(sc.html, { dir: sc.dir }) + (sc.hash ?? ''),
					{ touch: sc.touch },
				)
			} catch (e) {
				reference.set(sc.name, { snaps: [], errors: [], failed: e.message })
				continue
			}
			const { page, errors } = opened
			const snaps = [await page.evaluate(() => H.snapshot())]
			let failed = null
			for (const s of sc.steps) {
				try {
					await step(page, s)
				} catch (e) {
					failed = e.message.split('\n')[0]
					break
				}
				snaps.push(await page.evaluate(() => H.snapshot()))
			}
			reference.set(sc.name, { snaps, errors, failed })
			await page.close()
		}

		for (const config of configs) {
			const names = loadNames(config)
			const runs = [
				...SCENARIOS.map((sc) => [sc, 'runtime.js', '']),
				// a alternativa sem módulo: nomes de globalThis.BOOTSWATCH_NAMES
				...SCENARIOS.filter((sc) => GLOBAL_NAMES_SCENARIOS.includes(sc.name)).map((sc) => [
					sc,
					'runtime-global.js',
					' (names-global.js)',
				]),
			]
			for (const [sc, runtime, variant] of runs) {
				const test = `${config}${variant} · ${sc.name}`
				const ref = reference.get(sc.name)
				const unknown = unknownClasses(sc.html, names)
				if (unknown.length) {
					report.fail(test, `fixture com classe que não existe: ${unknown.join(', ')}`)
					continue
				}
				if (ref.failed || ref.errors.length) {
					report.fail(
						test,
						`o próprio Bootstrap original falhou no fixture: ${ref.failed ?? ref.errors.join(' | ')}`,
					)
					continue
				}
				let opened
				try {
					opened = await open(
						browser,
						base +
							runtimePage(
								config,
								rootTag(names, 'bootstrap', `<div id="t">${sc.html}</div>`, {
									id: 'root',
								}) + OUTSIDE,
								{ runtime, dir: sc.dir },
							) +
							(sc.hash ?? ''),
						{ touch: sc.touch },
					)
				} catch (e) {
					report.fail(test, e.message)
					continue
				}
				const { page, errors } = opened
				const problems = []
				const snaps = [await page.evaluate(() => H.snapshot())]
				for (const s of sc.steps) {
					try {
						await step(page, s)
					} catch (e) {
						problems.push(`passo ${JSON.stringify(s)}: ${e.message.split('\n')[0]}`)
						break
					}
					snaps.push(await page.evaluate(() => H.snapshot()))
				}
				if (errors.length) problems.push(`erros na página: ${errors.join(' | ')}`)
				snaps.forEach((snap, i) => {
					const d = diff(ref.snaps[i], snap)
					if (d.length)
						problems.push(
							`depois do passo ${i} (${i ? JSON.stringify(sc.steps[i - 1]) : 'carga'}):\n      ${d.join('\n      ')}`,
						)
				})
				const stamp = await page.evaluate(() => H.stampCheck())
				if (stamp.length)
					problems.push(
						`carimbo errado em elementos criados: ${stamp.slice(0, 5).join('; ')}`,
					)
				// o fixture exercita o componente? (passos que mudam o estado na referência,
				// elementos que o JS cria)
				const changed = ref.snaps
					.slice(1)
					.filter((x, i) => JSON.stringify(x) !== JSON.stringify(ref.snaps[i])).length
				const created = new Set(
					ref.snaps.flatMap((x) =>
						[...(x.tree ?? []), ...x.floating.flat()]
							.filter((n) => n.js)
							.map((n) => `${n.tag}.${n.cls}`),
					),
				).size
				if (!changed && !created)
					problems.push(
						'o fixture não exercita o componente: nenhum passo muda o estado e o JS não cria nada',
					)
				const label = `${test} [passos que mudam: ${changed}/${sc.steps.length}, tipos de elemento criados: ${created}]`
				if (problems.length) report.fail(label, problems.slice(0, 4).join('\n    '))
				else report.pass(label)
				await page.close()
			}

			for (const [label, fn] of [
				['dois temas + tema aninhado', themesTest],
				['scrollLock', scrollLockTest],
				['enableDataApi(raiz)', dataApiRootTest],
				['tooltip fora de tema', outsideThemeTest],
			])
				await guarded(`${config} · ${label}`, report, () =>
					fn(browser, base, config, report),
				)
			for (const [label, fn] of EXTRA_TESTS)
				await guarded(`${config} · ${label}`, report, () => fn(ctx, config, report))
		}
		await guarded('ESM sem efeito colateral', report, () =>
			noSideEffectsTest(browser, base, configs[0], report),
		)
	} finally {
		await scrollbarBrowser.close()
		await browser.close()
		server.close()
	}
}

/** Um erro inesperado num teste especial vira falha registrada, sem parar os outros. */
async function guarded(test, report, fn) {
	try {
		await fn()
	} catch (e) {
		report.fail(test, `erro no teste: ${e.message.split('\n')[0]}`)
	}
}

// ---- dois temas + tema aninhado -------------------------------------------------------

async function themesTest(browser, base, config, report) {
	const names = loadNames(config)
	const block = (k) => `
		<button type="button" class="btn btn-solid theme-secondary m-5" data-bs-toggle="tooltip" data-bs-title="Dica ${k}" data-t="tip-${k}">Dica</button>
		<button type="button" class="btn btn-solid theme-secondary m-5" data-bs-toggle="popover" data-bs-title="T" data-bs-content="C" data-t="pop-${k}">Pop</button>
		<button type="button" class="btn btn-solid theme-secondary" data-bs-toggle="menu" data-bs-container="true" data-t="menu-${k}">Menu</button>
		<div class="menu" data-t="m-${k}"><button type="button" class="menu-item">Item</button></div>
		<div class="tooltip show" style="position: static"><div class="tooltip-inner" data-t="tip-sample-${k}">x</div></div>
		<div class="popover show" style="position: static" data-t="pop-sample-${k}"><div class="popover-body">x</div></div>
		<div class="menu show" style="position: static" data-t="menu-sample-${k}"></div>`
	const inner = rootTag(names, 'flatly', block('inner'), { id: 'inner' })
	const body =
		rootTag(names, 'darkly', block('outer') + inner, { id: 'outer' }) +
		rootTag(names, 'bootstrap', block('side'), { id: 'side' })
	const { page, errors } = await open(
		browser,
		base + runtimePage(config, body, { themes: ['bootstrap', 'darkly', 'flatly'] }),
	)
	const problems = []
	for (const k of ['outer', 'inner', 'side']) {
		// pela API: um flutuante aberto não pode cobrir o botão do próximo
		await page.evaluate(async (k) => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			await B.Tooltip.getOrCreateInstance($(`tip-${k}`)).show()
			await B.Popover.getOrCreateInstance($(`pop-${k}`)).show()
			await B.Menu.getOrCreateInstance($(`menu-${k}`)).show()
			await H.settle(100)
		}, k)
		const r = await page.evaluate((k) => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			const style = (el) =>
				el && {
					bg: getComputedStyle(el).backgroundColor,
					color: getComputedStyle(el).color,
				}
			const owner = (el) => el?.parentElement?.id ?? null
			const tipId = $(`tip-${k}`).getAttribute('aria-describedby')
			const tip = document.getElementById(tipId)
			const popId = $(`pop-${k}`).getAttribute('aria-describedby')
			const pop = document.getElementById(popId)
			const menu = $(`m-${k}`)
			return {
				tipParent: owner(tip),
				tip: style(tip?.querySelector(H.sel('.tooltip-inner'))),
				tipSample: style($(`tip-sample-${k}`)),
				popParent: owner(pop),
				pop: style(pop),
				popSample: style($(`pop-sample-${k}`)),
				menuParent: owner(menu),
				menuShown: menu.classList.contains(H.name('show')),
				menu: style(menu),
				menuSample: style($(`menu-sample-${k}`)),
			}
		}, k)
		const expected = { outer: 'outer', inner: 'inner', side: 'side' }[k]
		if (r.tipParent !== expected)
			problems.push(`${k}: tooltip em #${r.tipParent}, esperava #${expected}`)
		if (r.popParent !== expected)
			problems.push(`${k}: popover em #${r.popParent}, esperava #${expected}`)
		if (r.menuParent !== expected)
			problems.push(`${k}: menu (container true) em #${r.menuParent}, esperava #${expected}`)
		if (!r.menuShown) problems.push(`${k}: menu não abriu`)
		for (const [what, got, want] of [
			['tooltip', r.tip, r.tipSample],
			['popover', r.pop, r.popSample],
			['menu', r.menu, r.menuSample],
		])
			if (JSON.stringify(got) !== JSON.stringify(want))
				problems.push(
					`${k}: ${what} com cores ${JSON.stringify(got)}, o tema dá ${JSON.stringify(want)}`,
				)
		// fecha antes do próximo bloco
		await page.evaluate(async (k) => {
			const $ = (t) => document.querySelector(`[data-t="${t}"]`)
			await B.Tooltip.getInstance($(`tip-${k}`))?.hide()
			await B.Popover.getInstance($(`pop-${k}`))?.hide()
			await B.Menu.getInstance($(`menu-${k}`))?.hide()
			await H.settle(100)
		}, k)
	}
	const samples = await page.evaluate(() =>
		['outer', 'inner', 'side'].map(
			(k) =>
				getComputedStyle(document.querySelector(`[data-t="tip-sample-${k}"]`))
					.backgroundColor,
		),
	)
	if (new Set(samples).size < 2)
		problems.push(`os temas não diferem no tooltip (${samples}); o teste não distingue nada`)
	const stamp = await page.evaluate(() => H.stampCheck())
	if (stamp.length) problems.push(`carimbo: ${stamp.slice(0, 5).join('; ')}`)
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	const test = `${config} · dois temas + tema aninhado (tooltip, popover, menu)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
	await page.close()
}

// ---- trava de rolagem -----------------------------------------------------------------

async function scrollLockTest(browser, base, config, report) {
	const names = loadNames(config)
	const dialog = (id, attrs = '') =>
		`<dialog class="dialog" id="${id}" ${attrs} data-t="${id}"><div class="dialog-body">x
			<button type="button" class="btn-close" data-bs-dismiss="dialog" data-t="${id}-x"></button></div></dialog>
		<button type="button" class="btn" data-bs-toggle="dialog" data-bs-target="#${id}" data-t="${id}-tg">abrir</button>`
	const body = rootTag(
		names,
		'bootstrap',
		`<div style="height: 3000px">${dialog('none')}${dialog('page', 'data-bs-scroll-lock="true"')}${dialog('box', 'data-bs-scroll-lock="#scroller"')}
		<div id="scroller" data-t="scroller" style="height: 100px; overflow: auto; padding-right: 3px"><div style="height: 400px"></div></div></div>`,
		{ id: 'root' },
	)
	const { page, errors } = await open(browser, base + runtimePage(config, body))
	const state = () =>
		page.evaluate(() => {
			const look = (el) => ({ cls: el.className, style: el.style.cssText })
			return {
				html: look(document.documentElement),
				body: look(document.body),
				root: look(document.getElementById('root')),
				scroller: look(document.getElementById('scroller')),
			}
		})
	const problems = []
	const before = await state()
	const open_ = H_name(names, 'dialog-open')
	const check = async (label, fn) => {
		const got = await state()
		const msg = fn(got)
		if (msg) problems.push(`${label}: ${msg} ${JSON.stringify(got)}`)
	}
	// padrão: nada muda fora do diálogo
	await step(page, { click: 'none-tg' })
	await check('scrollLock padrão', (s) =>
		JSON.stringify(s) !== JSON.stringify(before) ? 'mudou algo fora do diálogo' : null,
	)
	await step(page, { click: 'none-x' })
	// true: a página
	await step(page, { click: 'page-tg' })
	await check('scrollLock true', (s) =>
		!s.html.cls.split(' ').includes(open_) || !/overflow: hidden !important/.test(s.html.style)
			? `<html> sem "${open_}" + overflow hidden`
			: JSON.stringify([s.body, s.root, s.scroller]) !==
					JSON.stringify([before.body, before.root, before.scroller])
				? 'mexeu em outro elemento'
				: null,
	)
	await step(page, { click: 'page-x' })
	await check('scrollLock true, depois de fechar', (s) =>
		JSON.stringify(s) !== JSON.stringify(before) ? 'não voltou ao estado anterior' : null,
	)
	// seletor: o elemento
	await step(page, { click: 'box-tg' })
	await check('scrollLock "#scroller"', (s) =>
		!s.scroller.cls.split(' ').includes(open_) ||
		!/overflow: hidden !important/.test(s.scroller.style)
			? `#scroller sem "${open_}" + overflow hidden`
			: JSON.stringify(s.html) !== JSON.stringify(before.html)
				? 'mexeu no <html>'
				: null,
	)
	await step(page, { click: 'box-x' })
	await check('scrollLock "#scroller", depois de fechar', (s) =>
		JSON.stringify(s) !== JSON.stringify(before) ? 'não voltou' : null,
	)
	// contagem: dois diálogos no mesmo alvo (API)
	await page.evaluate(async () => {
		const a = BSR.Dialog.getOrCreateInstance(document.getElementById('page'))
		const b = BSR.Dialog.getOrCreateInstance(document.getElementById('box'), {
			scrollLock: true,
		})
		await a.show()
		await b.show()
		await b.hide()
		window.__afterOne = document.documentElement.className
		await a.hide()
	})
	await page.evaluate(() => H.settle(100))
	const afterOne = await page.evaluate(() => window.__afterOne)
	if (!afterOne.split(' ').includes(open_))
		problems.push('contagem: fechar um de dois diálogos destravou a página')
	await check('contagem, depois de fechar os dois', (s) =>
		JSON.stringify(s) !== JSON.stringify(before) ? 'não voltou' : null,
	)
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	const test = `${config} · scrollLock (padrão nada, true, seletor, contagem)`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
	await page.close()
}

const H_name = (names, source) => names.classes[source]

// ---- data API por raiz ----------------------------------------------------------------

async function dataApiRootTest(browser, base, config, report) {
	const names = loadNames(config)
	const block = (
		k,
	) => `<button type="button" class="btn" data-bs-toggle="collapse" data-bs-target="#c-${k}" data-t="tg-${k}">x</button>
		<div class="collapse" id="c-${k}" data-t="c-${k}">y</div>`
	const body = rootTag(
		names,
		'bootstrap',
		`<div id="a">${block('a')}</div><div id="b">${block('b')}</div>`,
		{ id: 'root' },
	)
	const { page, errors } = await open(
		browser,
		base +
			runtimePage(config, body, {
				enable: "BSR.enableDataApi(document.getElementById('a')); BSR.enableDataApi(document.getElementById('a'))",
			}),
	)
	await step(page, { click: 'tg-a' })
	await step(page, { click: 'tg-b' })
	const shown = await page.evaluate(() =>
		['a', 'b'].map((k) =>
			document.querySelector(`[data-t="c-${k}"]`).classList.contains(H.name('show')),
		),
	)
	const problems = []
	if (!shown[0])
		problems.push(
			'clique dentro da raiz registrada não abriu (ou abriu e fechou: registro em dobro)',
		)
	if (shown[1]) problems.push('clique fora da raiz registrada abriu')
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	const test = `${config} · enableDataApi(raiz): só a raiz, idempotente`
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
	await page.close()
}

// ---- tooltip fora de tema -------------------------------------------------------------

async function outsideThemeTest(browser, base, config, report) {
	const names = loadNames(config)
	const body = `<button type="button" id="lost">sem tema</button>${rootTag(names, 'bootstrap', '', { id: 'root' })}`
	const { page } = await open(browser, base + runtimePage(config, body))
	const message = await page.evaluate(async () => {
		try {
			await BSR.Tooltip.getOrCreateInstance(document.getElementById('lost'), {
				title: 'x',
			}).show()
			return null
		} catch (e) {
			return e.message
		}
	})
	const test = `${config} · tooltip fora de qualquer tema dá erro claro`
	if (message && /fora de qualquer raiz de tema/.test(message)) report.pass(test)
	else
		report.fail(
			test,
			`esperava erro "fora de qualquer raiz de tema", veio ${JSON.stringify(message)}`,
		)
	await page.close()
}

// ---- importar não registra nada ----------------------------------------------------------

async function noSideEffectsTest(browser, base, config, report) {
	const names = loadNames(config)
	const body = rootTag(
		names,
		'bootstrap',
		`<button type="button" class="btn" data-bs-toggle="dialog" data-bs-target="#d" data-t="tg">x</button>
		<dialog class="dialog" id="d" data-t="d"><div class="dialog-body">y</div></dialog>`,
		{ id: 'root' },
	)
	const url = register(`<!doctype html><html><head><meta charset="utf-8">
${styles(config, ['bootstrap'])}
<script type="importmap">${JSON.stringify({ imports: { '#bootswatch-names': `/test/.cache/${config}/names.js` } })}</script>
</head><body>${body}
<script>window.NAMES = ${JSON.stringify(names)}</script>${HARNESS}
<script>H.prepare(document.body)</script>
<script type="module">import Dialog, { enableDataApi } from '/dist/dialog.js'; window.B = { Dialog, enableDataApi }</script>
</body></html>`)
	const { page, errors } = await open(browser, base + url)
	await step(page, { click: 'tg' })
	const before = await page.evaluate(() => document.getElementById('d').open)
	await page.evaluate(() => B.enableDataApi())
	await step(page, { click: 'tg' })
	const after = await page.evaluate(() => document.getElementById('d').open)
	const test = 'ESM: importar dialog.js não registra a data API; enableDataApi() registra'
	const problems = []
	if (before) problems.push('o clique abriu o diálogo antes de enableDataApi()')
	if (!after) problems.push('depois de enableDataApi() o clique não abriu')
	if (errors.length) problems.push(`erros: ${errors.join(' | ')}`)
	if (problems.length) report.fail(test, problems.join('\n    '))
	else report.pass(test)
	await page.close()
}

export { THEMES }
