/**
 * Cenários comparados com o Bootstrap 6 original: mesma marcação (com os nomes do
 * Bootstrap; a página do runtime troca pelos nomes da configuração), mesmos passos.
 * Depois de cada passo os dois lados tiram um retrato (classes de volta aos nomes de
 * origem, atributos de estado, visibilidade, estilo calculado, `::backdrop`) e têm de
 * dar igual.
 *
 * Passos: { click }, { clickAt: [x, y] }, { hover }, { focus }, { type: [t, texto] }, { press }, { move: [x, y] },
 * { viewport: [largura, altura] }, { js } (código com `B` = API dos componentes e `$` = elemento por data-t), { wait },
 * { until } (expressão JS com `B`, `$` e `H`: espera ficar verdadeira), { swipe: [t, dx] } (pointer events
 * de toque), { drag: [t, dx] } (rolagem sintetizada pelo Chromium; ver `drag` em browser.mjs).
 *
 * Opções do cenário (valem nas duas páginas): `dir: 'rtl'` no `<html>`, `hash` na URL, `touch` (tela
 * de toque).
 */

/** O slide `t` está ativo. */
const active = (t) => `$('${t}').classList.contains(H.name('active'))`

const carousel = (
	id,
	attrs = '',
) => `<div id="${id}" class="carousel" ${attrs} data-t="car"><div class="carousel-inner" data-t="vp">
		<div class="carousel-item active" data-t="i1">Um</div><div class="carousel-item" data-t="i2">Dois</div><div class="carousel-item" data-t="i3">Três</div></div>
	<button type="button" class="btn" data-bs-target="#${id}" data-bs-slide="prev" data-t="prev"><span class="carousel-icon-prev"></span></button>
	<button type="button" class="btn" data-bs-target="#${id}" data-bs-slide="next" data-t="next"><span class="carousel-icon-next"></span></button></div>`

const drawer = (
	id,
) => `<button type="button" class="btn" data-bs-toggle="drawer" data-bs-target="#${id}" data-t="tg">Gaveta</button>
	<dialog class="drawer drawer-start" id="${id}" aria-labelledby="${id}t" data-t="o">
		<div class="drawer-header" data-t="oh"><h2 id="${id}t">Gaveta</h2></div><div class="drawer-body" data-t="ob">Conteúdo</div>
	</dialog>`

export const SCENARIOS = [
	{
		name: 'alert: fechar',
		html: `<div class="alert theme-warning show" role="alert" data-t="alert">Aviso
			<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Fechar" data-t="x"></button></div>`,
		steps: [{ click: 'x' }],
	},
	{
		name: 'button: alternar',
		html: '<button type="button" class="btn btn-solid theme-primary" data-bs-toggle="button" data-t="b">Alternar</button>',
		steps: [{ click: 'b' }, { click: 'b' }],
	},
	{
		name: 'collapse: abrir e fechar',
		html: `<button type="button" class="btn btn-solid theme-primary" data-bs-toggle="collapse" data-bs-target="#c1" aria-expanded="false" data-t="tg">Abrir</button>
			<div class="collapse" id="c1" data-t="c"><div class="p-3 border">Conteúdo</div></div>`,
		steps: [{ click: 'tg' }, { click: 'tg' }],
	},
	{
		name: 'dialog: modal, ::backdrop, fechar e Esc',
		html: `<button type="button" class="btn btn-solid theme-primary" data-bs-toggle="dialog" data-bs-target="#d1" data-t="tg">Abrir</button>
			<dialog class="dialog" id="d1" aria-labelledby="d1t" data-t="d">
				<div class="dialog-header"><h2 class="dialog-title" id="d1t">Título</h2>
					<button type="button" class="btn-close" data-bs-dismiss="dialog" aria-label="Fechar" data-t="x"></button></div>
				<div class="dialog-body"><p>Corpo</p></div>
				<div class="dialog-footer"><button type="button" class="btn btn-solid theme-secondary" data-bs-dismiss="dialog">Fechar</button></div>
			</dialog>`,
		steps: [{ click: 'tg' }, { click: 'x' }, { click: 'tg' }, { press: 'Escape' }],
	},
	{
		name: 'drawer: abrir e fechar',
		html: `<button type="button" class="btn btn-solid theme-primary" data-bs-toggle="drawer" data-bs-target="#o1" data-t="tg">Gaveta</button>
			<dialog class="drawer drawer-start" id="o1" aria-labelledby="o1t" data-t="o">
				<div class="drawer-header"><h2 id="o1t">Gaveta</h2>
					<button type="button" class="btn-close" data-bs-dismiss="drawer" aria-label="Fechar" data-t="x"></button></div>
				<div class="drawer-body">Conteúdo</div>
			</dialog>`,
		steps: [{ click: 'tg' }, { click: 'x' }],
	},
	{
		name: 'drawer responsivo (md:drawer): em linha na tela larga, gaveta na estreita',
		html: `<button type="button" class="btn" data-bs-toggle="drawer" data-bs-target="#o2" data-t="tg">Gaveta</button>
			<dialog class="md:drawer drawer-start" id="o2" aria-labelledby="o2t" data-t="o">
				<div class="drawer-header"><h2 id="o2t">Gaveta</h2>
					<button type="button" class="btn-close" data-bs-dismiss="drawer" aria-label="Fechar" data-t="x"></button></div>
				<div class="drawer-body">Conteúdo</div>
			</dialog>`,
		steps: [
			{ viewport: [500, 700] },
			{ click: 'tg' },
			{ click: 'x' },
			{ viewport: [1000, 700] },
		],
	},
	{
		name: 'menu: abrir, clique fora, Esc',
		html: `<div class="d-inline-block"><button type="button" class="btn btn-solid theme-secondary" data-bs-toggle="menu" aria-expanded="false" data-t="tg">Menu</button>
			<div class="menu" data-t="m"><button type="button" class="menu-item">Ação</button><a class="menu-item" href="#x">Link</a>
				<hr class="menu-divider"><button type="button" class="menu-item disabled" disabled>Desativado</button></div></div>`,
		steps: [{ click: 'tg' }, { clickAt: [990, 690] }, { click: 'tg' }, { press: 'Escape' }],
	},
	{
		name: 'menu: container true (vai para a raiz do tema)',
		html: `<button type="button" class="btn btn-solid theme-secondary" data-bs-toggle="menu" data-bs-container="true" aria-expanded="false" data-t="tg">Menu</button>
			<div class="menu" data-t="m"><button type="button" class="menu-item">Ação</button></div>`,
		steps: [{ click: 'tg' }, { click: 'tg' }],
	},
	{
		name: 'tab: trocar de aba',
		html: `<nav class="nav nav-tabs" role="tablist">
				<button type="button" class="nav-link active" data-bs-toggle="tab" data-bs-target="#p1" role="tab" aria-selected="true" data-t="t1">Um</button>
				<button type="button" class="nav-link" data-bs-toggle="tab" data-bs-target="#p2" role="tab" aria-selected="false" data-t="t2">Dois</button></nav>
			<div class="tab-content"><div class="tab-pane active show" id="p1" role="tabpanel" data-t="p1">Um</div>
				<div class="tab-pane" id="p2" role="tabpanel" data-t="p2">Dois</div></div>`,
		steps: [{ click: 't2' }, { click: 't1' }],
	},
	{
		name: 'toast: mostrar e fechar',
		html: `<div class="toast" role="status" aria-live="polite" aria-atomic="true" data-t="toast">
			<div class="toast-header"><strong class="me-auto">Aviso</strong>
				<button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Fechar" data-t="x"></button></div>
			<div class="toast-body">Olá</div></div>`,
		steps: [
			{ js: "B.Toast.getOrCreateInstance($('toast'), { autohide: false }).show()" },
			{ click: 'x' },
		],
	},
	{
		name: 'tooltip: hover e saída',
		html: '<button type="button" class="btn btn-solid theme-secondary m-5" data-bs-toggle="tooltip" data-bs-title="Dica" data-t="b">Passe</button>',
		steps: [{ hover: 'b' }, { move: [700, 500] }],
	},
	{
		name: 'popover: abrir e fechar por clique',
		html: '<button type="button" class="btn btn-solid theme-danger m-5" data-bs-toggle="popover" data-bs-title="Título" data-bs-content="Conteúdo" data-t="b">Clique</button>',
		steps: [{ click: 'b' }, { click: 'b' }],
	},
	{
		name: 'carousel: próximo e anterior',
		html: `<div id="car" class="carousel" data-t="car"><div class="carousel-inner">
				<div class="carousel-item active" data-t="i1">Um</div><div class="carousel-item" data-t="i2">Dois</div><div class="carousel-item" data-t="i3">Três</div></div>
			<button type="button" class="btn" data-bs-target="#car" data-bs-slide="prev" data-t="prev"><span class="carousel-icon-prev"></span></button>
			<button type="button" class="btn" data-bs-target="#car" data-bs-slide="next" data-t="next"><span class="carousel-icon-next"></span></button></div>`,
		steps: [
			{ click: 'next' },
			{ wait: 700 },
			{ click: 'next' },
			{ wait: 700 },
			{ click: 'prev' },
			{ wait: 700 },
		],
	},
	{
		name: 'toggler: classe no alvo',
		html: `<button type="button" class="btn btn-solid theme-primary" data-bs-toggle="toggler" data-bs-target="#tt" data-bs-value="d-none" data-t="b">Alterna</button>
			<div id="tt" data-t="x">Alvo</div>`,
		steps: [{ click: 'b' }, { click: 'b' }],
	},
	{
		name: 'combobox: abrir e escolher',
		html: `<button type="button" class="form-control combobox-toggle" data-bs-toggle="combobox" data-t="tg"><span class="combobox-value">Escolha</span></button>
			<div class="menu" data-t="m"><button type="button" class="menu-item" data-bs-value="a" data-t="ia">Maçã</button>
				<button type="button" class="menu-item" data-bs-value="b">Banana</button></div>`,
		steps: [{ click: 'tg' }, { click: 'ia' }],
	},
	{
		name: 'datepicker: popup no foco, Esc',
		html: '<input type="text" class="form-control" data-bs-toggle="datepicker" data-bs-selected-dates="[&quot;2026-12-18&quot;]" data-t="i">',
		steps: [{ focus: 'i' }, { wait: 300 }, { press: 'Escape' }],
	},
	{
		name: 'datepicker: em linha (DOM do vanilla-calendar-pro)',
		html: '<div data-bs-toggle="datepicker" data-bs-inline="true" data-bs-selected-dates="[&quot;2026-12-18&quot;]" data-t="dp"></div>',
		steps: [{ wait: 300 }],
	},
	{
		name: 'range: bolha e marcas',
		html: '<div class="form-range" data-bs-ticks="true" data-t="r"><input type="range" class="form-range-input" min="0" max="4" value="1" list="rl"><datalist id="rl"><option value="0"></option><option value="2"></option><option value="4"></option></datalist></div>',
		steps: [{ focus: 'r' }],
	},
	{
		name: 'otp: digitar',
		html: '<div class="otp" data-bs-otp data-t="o"><input type="text" class="form-control" maxlength="6" autocomplete="one-time-code" data-t="in"></div>',
		steps: [{ type: ['in', '123'] }],
	},
	{
		name: 'strength: digitar senha',
		html: `<input type="password" class="form-control" id="pw" data-t="pw">
			<div class="strength" data-bs-strength data-bs-input="#pw" data-t="s"></div><div class="strength-text"></div>`,
		steps: [{ type: ['pw', 'abc'] }, { type: ['pw', 'Abc123!xyz'] }],
	},
	{
		name: 'nav-overflow: itens que não cabem vão para o menu',
		html: `<div class="nav-overflow" data-bs-toggle="nav-overflow" style="width: 260px" data-t="n"><ul class="nav">
			<li class="nav-item"><a class="nav-link" href="#1">Primeiro</a></li><li class="nav-item"><a class="nav-link" href="#2">Segundo</a></li>
			<li class="nav-item"><a class="nav-link" href="#3">Terceiro</a></li><li class="nav-item"><a class="nav-link" href="#4">Quarto</a></li>
			<li class="nav-item"><a class="nav-link" href="#5">Quinto</a></li></ul></div>`,
		steps: [{ wait: 300 }],
	},
	{
		name: 'scrollspy: link ativo segue a rolagem',
		html: `<nav id="sp" class="nav"><a class="nav-link" href="#s1" data-t="l1">1</a><a class="nav-link" href="#s2" data-t="l2">2</a></nav>
			<div data-bs-spy="scroll" data-bs-target="#sp" tabindex="0" style="height: 120px; overflow: auto" data-t="box">
				<div id="s1" style="height: 300px">Um</div><div id="s2" style="height: 300px">Dois</div></div>`,
		steps: [{ wait: 200 }, { js: "$('box').scrollTop = 350" }, { wait: 400 }],
	},
	// ---- RTL ---------------------------------------------------------------------------
	{
		name: 'RTL: tooltip "right" vai para a esquerda, submenu abre à esquerda',
		dir: 'rtl',
		html: `<button type="button" class="btn m-5" data-bs-toggle="tooltip" data-bs-placement="right" data-bs-title="Dica" data-t="b">Dica</button>
			<div class="d-inline-block"><button type="button" class="btn" data-bs-toggle="menu" aria-expanded="false" data-t="tg">Menu</button>
				<div class="menu" data-t="m"><button type="button" class="menu-item">Ação</button>
					<div class="submenu"><button type="button" class="menu-item" data-t="sub">Mais</button>
						<div class="menu" data-t="sm"><button type="button" class="menu-item">Sub</button></div></div></div></div>`,
		steps: [
			{ hover: 'b' },
			{ move: [5, 690] },
			{ click: 'tg' },
			{ click: 'sub' },
			{ press: 'Escape' },
		],
	},
	{
		name: 'RTL: drawer-start fecha deslizando para a direita (toque)',
		dir: 'rtl',
		touch: true,
		html: drawer('dr'),
		steps: [{ click: 'tg' }, { swipe: ['oh', -120] }, { swipe: ['oh', 120] }],
	},
	// ---- toque -------------------------------------------------------------------------
	{
		name: 'drawer: fecha deslizando para a esquerda (toque)',
		touch: true,
		html: drawer('dl'),
		steps: [{ click: 'tg' }, { swipe: ['oh', 120] }, { swipe: ['oh', -120] }],
	},
	{
		name: 'carousel: toque no trilho para o autoplay; rolar troca o slide',
		touch: true,
		html: `<div class="m-5">${carousel('cd', 'data-bs-autoplay="true" data-bs-interval="60000"')}</div>`,
		steps: [
			{ swipe: ['vp', -300] },
			{ drag: ['vp', -700] },
			{ until: active('i2') },
			{ wait: 300 },
		],
	},
	// ---- autoplay ----------------------------------------------------------------------
	{
		name: 'carousel: autoplay (data-bs-autoplay)',
		// longe do canto: o ponteiro do Playwright fica em (0, 0), e o hover pausa
		html: `<div class="m-5">${carousel('ca', 'data-bs-autoplay="true" data-bs-interval="900"')}</div>`,
		steps: [{ until: active('i2') }, { until: active('i3') }],
	},
	// ---- data-bs-hash ------------------------------------------------------------------
	{
		name: 'data-bs-hash: collapse aberto pela URL, aba pelo hashchange',
		hash: '#hc',
		html: `<button type="button" class="btn" data-bs-toggle="collapse" data-bs-target="#hc" aria-expanded="false" data-t="tg">Abrir</button>
			<div class="collapse" id="hc" data-bs-hash data-t="c"><div class="p-3 border">Conteúdo</div></div>
			<nav class="nav nav-tabs" role="tablist">
				<button type="button" class="nav-link active" data-bs-toggle="tab" data-bs-target="#hp1" role="tab" aria-selected="true" data-t="t1">Um</button>
				<button type="button" class="nav-link" data-bs-toggle="tab" data-bs-target="#hp2" role="tab" aria-selected="false" data-t="t2">Dois</button></nav>
			<div class="tab-content"><div class="tab-pane active show" id="hp1" role="tabpanel" data-t="p1">Um</div>
				<div class="tab-pane" id="hp2" role="tabpanel" data-bs-hash data-t="p2">Dois</div></div>`,
		steps: [{ js: "location.hash = '#hp2'", wait: 400 }],
	},
	// ---- combobox com vários valores ---------------------------------------------------
	{
		name: 'combobox múltiplo: chips, remover chip',
		html: `<div class="form-control combobox-control" data-bs-toggle="combobox" data-bs-multiple="true" data-t="cb">
				<input type="text" class="form-ghost" aria-label="Frutas" data-t="in"></div>
			<div class="menu" data-t="m"><button type="button" class="menu-item" data-bs-value="a" data-t="ia">Maçã</button>
				<button type="button" class="menu-item" data-bs-value="b" data-t="ib">Banana</button>
				<button type="button" class="menu-item" data-bs-value="c">Caju</button></div>`,
		steps: [
			{ click: 'in' },
			{ click: 'ia' },
			{ click: 'ib' },
			{ js: "$('cb').querySelector(H.sel('.chip-dismiss')).click()" },
			{ press: 'Escape' },
		],
	},
	// ---- datepicker: intervalo ---------------------------------------------------------
	{
		name: 'datepicker: intervalo (multiple-ranged), em linha',
		html: '<div data-bs-toggle="datepicker" data-bs-inline="true" data-bs-selection-mode="multiple-ranged" data-t="dp"></div>',
		steps: [{ wait: 300 }, { js: DAY(9) }, { js: DAY(13) }],
	},
]

/** Clica o dia `n` (a partir de 0) do mês mostrado: independe da data de hoje. */
function DAY(n) {
	return `$('dp').querySelectorAll('[data-vc-date-month="current"] button')[${n}].click()`
}
