#!/usr/bin/env node
/**
 * Todos os testes: gera o runtime, compila, prepara as configurações de CSS/nomes e roda
 * os testes estáticos e os de navegador. Sai com 1 se algum falhar.
 *
 *   node test/run.mjs [--only=scope,hashed] [--skip-build]
 */

import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'

import { runBrowser } from './browser.mjs'
import { prepare, ROOT } from './prepare.mjs'
import { runStatic } from './static.mjs'

const args = process.argv.slice(2)
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)

const results = []
const report = {
	pass: (name) => {
		results.push({ name, ok: true })
		console.log(`  ok    ${name}`)
	},
	fail: (name, detail) => {
		results.push({ name, ok: false, detail })
		console.log(`  FALHA ${name}\n    ${detail}`)
	},
}

if (!args.includes('--skip-build')) {
	console.log('gerando e compilando')
	for (const script of ['bin/transform.mjs', 'bin/build.mjs'])
		execFileSync(process.execPath, [path.join(ROOT, script)], { stdio: 'inherit' })
}
console.log('preparando configurações')
const { RUNTIME_CLASSES } = await prepare({ log: console.log })
const configs = arg('only')?.split(',') ?? ['scope', 'hashed', 'custom']

console.log('\ntestes estáticos')
await runStatic({ configs, runtimeClasses: RUNTIME_CLASSES, report })
console.log('\ntestes no Chromium')
await runBrowser({ configs, report })

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length} passaram, ${failed.length} falharam`)
process.exit(failed.length ? 1 : 0)
