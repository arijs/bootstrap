# @arijs/bootstrap-runtime

Runtime JS do Bootstrap `6.0.0-alpha.2` para o CSS gerado pelo protótipo do bootswatch-solid
(`arijs/bootswatch-solid`, pasta `next/`). O código não é um fork mantido à mão: sai do fonte
TypeScript oficial (pacote npm `bootstrap`, `js/src/*.ts`) por uma transformação automática. Todo
nome de classe, seletor com classe e custom property `--bs-*` passa a vir do **módulo de nomes**,
o mesmo que o CSS usa. Atualizar o Bootstrap é trocar a versão e rodar o script de novo; um padrão
que o script não conhece faz o script parar com arquivo:linha.

```bash
npm install
npm run build   # transform (gen/) + esbuild/tsc (dist/)
npm test        # build + testes estáticos + Chromium
```

## O que muda em relação ao Bootstrap

| | Bootstrap 6 | este runtime |
|---|---|---|
| nomes de classe, seletores, `--bs-*` | literais no JS | `import { show as N_show } from '#bootswatch-names'` |
| data API (`data-bs-*`) | registrada ao importar, no `document` | `enableDataApi(raiz = document)`, explícita, idempotente por raiz |
| tooltip, popover, popup do datepicker | `document.body` (ou o `<dialog>` aberto) | raiz do tema da origem (ou o `<dialog>` aberto dentro dela); fora de qualquer tema, erro |
| menu com `container: true` | `document.body` | raiz do tema do botão |
| trava de rolagem do Dialog/Drawer | `dialog-open` + `overflow: hidden` no `<html>`, sempre | opção `scrollLock`, padrão `false`: nada muda fora do diálogo |
| `--bs-breakpoint-*` (nav-overflow) | lido do `<html>` | lido do próprio elemento (a raiz do tema define) |
| elementos criados pelo runtime | estilizados pelas tags | levam as classes que o CSS do gerador exige: `stamp`, a do tema (modo `stamped`) e a de elemento (`el-button`) |

Os atributos `data-bs-*` e a API pública (classes, métodos, opções, eventos) são os do Bootstrap 6.

## Uso

### Módulo de nomes

O runtime importa `#bootswatch-names`. Quem usa aponta esse especificador para o `names.js` da
variante do CSS (o gerador escreve `dist/<variante>/names.js`):

```js
// vite.config.js / esbuild / rollup: alias
resolve: { alias: { '#bootswatch-names': '/caminho/para/dist/hashed/names.js' } }
```

```html
<!-- navegador, sem bundler -->
<script type="importmap">
{ "imports": {
	"#bootswatch-names": "/css/hashed/names.js",
	"@floating-ui/dom": "…", "vanilla-calendar-pro": "…"
} }
</script>
```

Não existe padrão embutido: sem o alias ou o import map, o import falha. A alternativa sem
módulo é `@arijs/bootstrap-runtime/names-global.js` (apontar `#bootswatch-names` para ele), que
lê `globalThis.BOOTSWATCH_NAMES` (o `names.json` do gerador), definido **antes** de o runtime
carregar. Um nome que falte no objeto é erro na carga.

Os imports são nomeados (`import { show }`), não um namespace: um nome que o `names.js` não
exporte é erro de ligação do módulo, não `undefined` em tempo de execução.

### Componentes

```js
import { Dialog, Tooltip, enableDataApi } from '@arijs/bootstrap-runtime'
enableDataApi()                        // todos os componentes, no document
```

```js
import Dialog, { enableDataApi } from '@arijs/bootstrap-runtime/dialog.js'
enableDataApi(document.querySelector('#app'))   // só o Dialog, só dentro de #app
```

Cada módulo de componente importa só o que o original importa (o teste confere o grafo).
Importar não registra nada. Sem `enableDataApi`, os componentes funcionam pela API
(`new Dialog(el).show()`), mas o que o Bootstrap faz por ouvintes globais não acontece:

- os atributos `data-bs-toggle`, `data-bs-dismiss` e os demais não respondem;
- o menu não fecha no clique fora;
- o drawer responsivo não sincroniza na carga nem no resize;
- o hash da URL não abre collapse/tab.

### Raiz do tema

A raiz é o ancestral mais próximo com a classe `vars` do módulo de nomes (o gerador a põe junto
da classe do tema: `<div class="bsw-darkly bsw-vars bsw-body">`). Com temas aninhados, vale a
de dentro: um tooltip num tema aninhado vai para a raiz aninhada e usa as cores dela.

Os elementos flutuantes sem a opção `container` são inseridos no mais interno entre:

- a raiz do tema da origem;
- o `<dialog>` aberto que contém a origem (camada de cima).

Fora de qualquer raiz, o runtime dá erro e pede a opção `container`; ele não cai no `body` por
conta própria.

### Carimbo: `stamp`, tema e elemento

O CSS do gerador não estiliza elemento nenhum sem classe do pacote (opção `explicit`,
padrão). Seletor de tag vira classe de elemento (`button` → `el-button`), e seletor sem
classe (`*`, `[type=button]`) exige o carimbo genérico `stamp`. No modo `stamped` cada
elemento também leva a classe do tema.

O runtime põe essas classes em todo elemento que ele mesmo cria, nesta ordem (a canônica do
gerador, que o `[class]` do CSS compara):

1. `stamp`;
2. a classe do tema da raiz mais próxima, só no modo `stamped` (no `native` ela tornaria o
   elemento uma nova raiz de `@scope`);
3. a classe de elemento da tag, se o Bootstrap estiliza a tag.

Isso vale para `createElement`, `className`, `innerHTML` dos ícones, o template do
tooltip/popover e o DOM do vanilla-calendar-pro. Este último é carimbado por um
MutationObserver enquanto o datepicker existir.

A tabela tag → classe (`gen/runtime/elements.ts`) é gerada pelo transformador: são as tags que
o `bootstrap.css` estiliza, menos `html`/`body`, pela mesma regra do gerador. Ela importa
`elButton`, `elSvg`… do módulo de nomes. Com `names.js` de um build com `explicit: false`
esses exports não existem, e o bundler para com "No matching export". O `names-global` funciona
nos dois casos.

A marcação que o usuário escreve é responsabilidade dele: a raiz (`stamp darklyTheme vars
body`) e cada elemento, com as classes do pacote na mesma ordem. Isso inclui o conteúdo HTML
que ele passa ao tooltip/popover e o valor de classe do Toggler.

### Trava de rolagem: `scrollLock`

Dialog e Drawer ganham a opção `scrollLock` (atributo `data-bs-scroll-lock`):

| valor | alvo |
|---|---|
| `false` (padrão) | nenhum: nada fora do diálogo muda |
| `true` | a página (`document.scrollingElement`) |
| seletor, elemento | o elemento |
| `(dialog) => elemento` | o que a função devolver |

O alvo recebe:

- a classe `dialog-open` do módulo de nomes;
- `overflow: hidden` inline;
- a compensação da barra de rolagem, medida nele mesmo.

Na página, os `.fixed-top`, `.fixed-bottom` e `.is-fixed` largos também ganham margem. A trava conta
referência por alvo: o alvo volta ao estado anterior quando o último diálogo fecha. Ela só vale
quando o Bootstrap travaria (diálogo modal; drawer com `scroll: false`).

## Como a transformação funciona

`bin/transform.mjs`, para cada `js/src/**/*.ts` do pacote `bootstrap`:

1. **Ajustes ancorados** (`transform/patches.mjs`). São os 11 pontos que a regra automática não
   resolve: trava de rolagem, contêineres, carimbo do template e do calendário, parâmetro de raiz
   nas funções de `util/` e a tabela de alvos do `data-bs-dismiss`. Cada ajuste procura o trecho
   original exato, que tem de aparecer uma única vez. O arquivo substituído por inteiro
   (`transform/replace/util/scroll-lock.ts`) confere o sha256 do original.
2. **Reescrita dos nomes** (`transform/rewrite.mjs`). O tipo de cada literal sai do contexto
   sintático, não do texto:
   - constante `CLASS_NAME_*`, `SELECTOR_*`, `PROPERTY_*`;
   - argumento de `classList.*`, `querySelector*`, `closest`, `matches`, `SelectorEngine.*`,
     `EventHandler.on` (seletor delegado), `getPropertyValue`/`setProperty`/`removeProperty`;
   - `className =` e o retorno de método `*ClassName`;
   - `class="…"` em template HTML.

   Os seletores passam pelo postcss-selector-parser. `[class*=":drawer"]` vira `:is(…)` com as
   classes que casam no CSS. Nomes montados em tempo de execução (`bs-${NAME}-auto`,
   `--bs-breakpoint-${x}`) viram tabelas (`pick`/`pickVar`) com todas as possibilidades do CSS.
   Literal com cara de nome num contexto desconhecido é erro, a menos que uma regra de
   `transform/not-names.mjs` diga por que não é nome (`NAME`, `DATA_KEY`, atributo, valor
   comparado…).
   O passo também cuida da criação de elementos:
   - `document.createElement` vira `createElement(tag, this._element)`;
   - `x.className = v` vira `setClassName(x, v)`;
   - `x.innerHTML = v` vira `setInnerHTML(x, v, this._element)`.
3. **Data API** (`transform/data-api.mjs`). Os comandos de nível de módulo e os blocos
   `static {}` com registro passam para `enableDataApi(root)`:
   - `document` vira `root`;
   - `load` vira `onWindowLoad`;
   - as buscas sem elemento passam a procurar dentro da raiz.

   Qualquer outro comando de nível de módulo é erro.
4. Imports de `#bootswatch-names` e do apoio escrito à mão (`src/runtime/`, copiado para
   `gen/runtime/`).

Saídas em `gen/`:

- os `.ts` transformados;
- `names-used.json` (os nomes que o runtime importa);
- `js-only-classes.json` (classes que o JS usa e nenhum CSS declara; o gerador as recebe por
  `RUNTIME_CLASSES`);
- `bootswatch-names.d.ts`;
- `names-global.ts`.

## Testes

`npm test` (Chromium do Playwright; o Playwright vem do sistema ou do `node_modules`). O
gerador vem de `BOOTSWATCH_NEXT`, por padrão `../../bootswatch-solid/next`. Configurações:

- `scope`: `@scope`, nomes do Bootstrap;
- `hashed`: modo stamped, classes e vars com hash;
- `custom`: `@scope` com prefixo `x-` e funções de hash próprias.

Cada configuração é gerada com `createGenerator(…).build()` sobre `bootstrap`, `darkly` e
`flatly`; a página carrega `base/all.css` e os `themes/<tema>.css` que usa.

Testes estáticos:

- nenhum nome do Bootstrap sobra como literal no `dist/` fora dos homônimos revisados em
  `test/literals-allowed.json`, cada um com contexto e motivo; um literal novo ou uma entrada que
  sumiu falham;
- os nomes de `names-used.json` existem no `names.js` de cada configuração, com o valor do
  `names.json`;
- `js-only-classes.json` é igual a `RUNTIME_CLASSES` do gerador;
- cada componente puxa os mesmos componentes que no Bootstrap original.

Testes no Chromium, por configuração:

- 22 cenários comparados com o `bootstrap.bundle.js` original na mesma marcação. Depois de cada
  passo, os dois lados tiram um retrato com:
  - as classes, convertidas de volta aos nomes de origem;
  - os atributos de estado;
  - a visibilidade;
  - o estilo calculado;
  - o `::backdrop`.

  Cada cenário diz quantos passos mudaram o estado e quantos tipos de elemento o JS criou. Um
  fixture que não exercita nada falha.
- elementos criados pelo runtime: exatamente `stamp`, tema (só stamped) e classe de elemento, nessa ordem;
- dois temas e um tema aninhado: tooltip, popover e menu (`container: true`) na raiz certa, com
  as cores do tema dela;
- `scrollLock`: padrão sem efeito, `true`, seletor, contagem com dois diálogos;
- `enableDataApi(raiz)`: só a raiz, idempotente;
- tooltip fora de tema: erro claro;
- quatro cenários repetidos com `names-global.js`;
- ESM: importar `dialog.js` não registra nada; `enableDataApi()` registra.

Sem teste automático:

- compensação da largura da barra de rolagem (o Chromium headless usa barras sobrepostas, de
  largura 0);
- o ajuste de toque do iOS;
- shadow DOM;
- RTL;
- hash da URL (`data-bs-hash`);
- carrossel com autoplay e gesto;
- combobox múltiplo com chips;
- datepicker em modo intervalo.
