/**
 * Literais com texto de classe que NÃO são nomes de classe. Cada regra diz por quê.
 *
 * Só são consultadas para literais em contexto que o transformador não reconhece e que
 * têm cara de nome (`'dialog'`, `'bs.alert'`, `'.bs.menu'`). Tudo que não casar com uma
 * regra daqui faz o transformador parar.
 */

import ts from 'typescript'

const RULES = [
	{
		why: 'nome do componente (forma DATA_KEY e os nomes de evento)',
		test: (_lit, { declName }) => declName === 'NAME',
	},
	{
		why: 'chave de dados e namespace de evento (`bs.alert`, `.bs.alert`), não seletor',
		test: (_lit, { declName }) =>
			/^(DATA_KEY|EVENT_KEY|DATA_API_KEY|EVENT_\w+)$/.test(declName ?? ''),
	},
	{
		why: 'nome de evento passado a `eventName()`',
		test: (_lit, { callee }) => /\.eventName$/.test(callee ?? ''),
	},
	{
		why: 'chave de `Data.get` (`bs.toast`)',
		test: (_lit, { callee }) => callee === 'Data.get',
	},
	{
		why: 'nome ou valor de atributo que não é `class` (`role="menu"`, `aria-haspopup="dialog"`)',
		test: (_lit, { callee, args, index }) =>
			/(^|\.)(_?setAttribute|getAttribute|hasAttribute|removeAttribute|toggleAttribute|_setAttributeIfNotExists)$/.test(
				callee ?? '',
			) &&
			!(args?.[0] && ts.isStringLiteral(args[0]) && args[0].text === 'class' && index > 0),
	},
	{
		why: "comparação com valor de estilo, tag, papel ou opção (`=== 'visible'`, `=== 'dialog'`)",
		test: (_lit, { binaryOp }) => binaryOp === '===' || binaryOp === '!==',
	},
	{
		why: 'valor de `role` atribuído por propriedade',
		test: (_lit, { assignTo }) => /\.role$/.test(assignTo ?? ''),
	},
	{
		why: "nome de componente comparado em lista (`['dialog', 'drawer']`) ou papel",
		test: (_lit, { inArrayOf }) => inArrayOf === 'includes',
	},
	{
		why: 'texto para leitura (`textContent`), não classe',
		test: (_lit, { assignTo }) => /\.(textContent|innerText)$/.test(assignTo ?? ''),
	},
	{
		why: 'nome de atributo em `attributeFilter` do MutationObserver',
		test: (_lit, { inArrayProp }) => inArrayProp === 'attributeFilter',
	},
	{
		why: 'lista percorrida em `for…of` cujo item só serve de nome de evento (`eventName(type)`), de pedaço de custom property (`--…${role}`) ou é comparada',
		test: (_lit, { forOfUses }) =>
			forOfUses !== undefined && forOfUses.length > 0 && forOfUses.every(Boolean),
	},
]

/** Usos da variável de um `for (const x of [...])`: `true` para cada uso que não é nome de classe. */
function forOfUses(loop, sf) {
	const decl = loop.initializer
	if (!ts.isVariableDeclarationList(decl) || decl.declarations.length !== 1) return undefined
	const id = decl.declarations[0].name
	if (!ts.isIdentifier(id)) return undefined
	const uses = []
	const visit = (n) => {
		if (ts.isIdentifier(n) && n.text === id.text && n !== id) {
			const p = n.parent
			const isEventName =
				ts.isCallExpression(p) &&
				/\.eventName$/.test(p.expression.getText(sf)) &&
				p.arguments[0] === n
			const span = p && ts.isTemplateSpan(p) ? p.parent : null
			const isVarPiece =
				span && ts.isTemplateExpression(span) && span.head.text.startsWith('--')
			const isComparison =
				ts.isBinaryExpression(p) &&
				[
					ts.SyntaxKind.EqualsEqualsEqualsToken,
					ts.SyntaxKind.ExclamationEqualsEqualsToken,
				].includes(p.operatorToken.kind)
			uses.push(Boolean(isEventName || isVarPiece || isComparison))
		}
		ts.forEachChild(n, visit)
	}
	visit(loop.statement)
	return uses
}

/** Contexto mínimo de um literal, para as regras acima. */
function contextOf(node, sf) {
	let child = node
	let p = node.parent
	while (p && (ts.isParenthesizedExpression(p) || ts.isConditionalExpression(p))) {
		child = p
		p = p.parent
	}
	const ctx = {}
	if (p && ts.isVariableDeclaration(p)) ctx.declName = p.name.getText(sf)
	if (p && ts.isCallExpression(p)) {
		ctx.callee = p.expression.getText(sf).replace(/\?\./g, '.').replace(/!/g, '')
		ctx.args = p.arguments
		ctx.index = p.arguments.indexOf(child)
	}
	if (p && ts.isBinaryExpression(p)) {
		const op = ts.tokenToString(p.operatorToken.kind)
		if (op === '=') ctx.assignTo = p.left.getText(sf)
		else ctx.binaryOp = op
	}
	if (p && ts.isArrayLiteralExpression(p)) {
		const call = p.parent?.parent
		if (call && ts.isCallExpression(call)) ctx.inArrayOf = call.expression.name?.text
		if (p.parent && ts.isPropertyAssignment(p.parent))
			ctx.inArrayProp = p.parent.name.getText(sf)
		if (p.parent && ts.isForOfStatement(p.parent) && p.parent.expression === p)
			ctx.forOfUses = forOfUses(p.parent, sf)
	}
	return ctx
}

/** Motivo pelo qual o literal não é nome, ou `null`. */
export function notAName(node, sf) {
	const ctx = contextOf(node, sf)
	return RULES.find((r) => r.test(node, ctx))?.why ?? null
}
