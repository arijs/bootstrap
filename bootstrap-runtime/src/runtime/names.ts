/**
 * Apoio ao código gerado: transforma nomes finais (vindos de `#bootswatch-names`) em
 * seletores e resolve nomes montados em tempo de execução.
 *
 * Escrito à mão; o transformador copia para `gen/runtime/`.
 */

/** `.nome` com escape: o nome final pode ter `:` (`lg:drawer`) ou outros caracteres. */
export const sel = (name: string): string => `.${CSS.escape(name)}`

/**
 * Nome de classe montado em tempo de execução (`bs-${NAME}-auto`). A tabela vem do
 * transformador, com todos os nomes de origem que casam com o padrão.
 */
export const pick = (table: Record<string, string>, source: string): string => {
	const name = table[source]
	if (name === undefined)
		throw new Error(`bootstrap-runtime: classe "${source}" não está no módulo de nomes`)
	return name
}

/**
 * Custom property montada em tempo de execução (`--bs-breakpoint-${x}`). Um nome fora da
 * tabela não existe no CSS; volta como veio, e a leitura dá vazio, como no Bootstrap.
 */
export const pickVar = (table: Record<string, string>, source: string): string =>
	table[source] ?? source
