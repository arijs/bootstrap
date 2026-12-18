// `FocusOptions.focusVisible` (HTML) ainda não está no lib DOM do TypeScript 5.9; o fonte
// do Bootstrap usa (menu.ts). Mesmo erro no fonte original com este tsconfig.
interface FocusOptions {
	focusVisible?: boolean
}
