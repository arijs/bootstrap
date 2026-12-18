/**
 * --------------------------------------------------------------------------
 * bootstrap-runtime: substitui util/scroll-lock.ts do Bootstrap 6
 * Licensed under MIT (https://github.com/twbs/bootstrap/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 *
 * Nada global implícito. O Bootstrap trava a rolagem pondo `dialog-open` (e o
 * `overflow: hidden` do CSS) no `<html>`. Aqui a trava só existe quando a opção
 * `scrollLock` do Dialog/Drawer escolhe um alvo:
 *
 * - `false` (padrão): nenhum elemento muda;
 * - `true`: a página (`document.scrollingElement`);
 * - um elemento, um seletor ou uma função `(dialog) => elemento`.
 *
 * O alvo recebe a classe `dialog-open` (nome do módulo de nomes), `overflow: hidden`
 * inline e a compensação da barra de rolagem, medida nele mesmo. Vários diálogos no
 * mesmo alvo contam referência; o alvo volta ao estado anterior quando o último fecha.
 *
 * O observador de remoção do diálogo continua (só lê): um diálogo removido do DOM
 * aberto ainda libera a trava e avisa o componente.
 */

import SelectorEngine from '../dom/selector-engine.js'
import { dialogOpen as N_dialogOpen, fixedBottom as N_fixedBottom, fixedTop as N_fixedTop, isFixed as N_isFixed } from '#bootswatch-names'
import { sel } from '../runtime/names.js'

const CLASS_NAME_OPEN = N_dialogOpen
const SELECTOR_FIXED_CONTENT = `${sel(N_fixedTop)}, ${sel(N_fixedBottom)}, ${sel(N_isFixed)}`

type ScrollLockTarget = (dialog: HTMLDialogElement) => Element | null | undefined
type ScrollLockOption = boolean | string | Element | ScrollLockTarget | null | undefined

type Owner = {
  target: HTMLElement | null
  onDetach?: () => void
}

type Lock = {
  count: number
  restore: () => void
}

type StyleChange = {
  element: HTMLElement
  property: string
  value: string
  priority: string
  adjustedValue: string
}

const owners = new Map<HTMLDialogElement, Owner>()
const locks = new Map<HTMLElement, Lock>()
let observer: MutationObserver | null = null

const getStyleChange = (element: HTMLElement, property: string, offset: number): StyleChange => {
  const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(property)) || 0
  return {
    element,
    property,
    value: element.style.getPropertyValue(property),
    priority: element.style.getPropertyPriority(property),
    adjustedValue: `${value + offset}px`
  }
}

/** O alvo é a rolagem da página (e não a de um elemento)? */
const isPage = (element: HTMLElement): boolean => {
  const document_ = element.ownerDocument
  return element === document_.documentElement || element === document_.scrollingElement
}

/** Resolve a opção `scrollLock` no elemento que recebe a trava, ou `null`. */
const resolveScrollLock = (option: ScrollLockOption, dialog: HTMLDialogElement): HTMLElement | null => {
  if (!option) {
    return null
  }

  const document_ = dialog.ownerDocument
  if (option === true) {
    return (document_.scrollingElement ?? document_.documentElement) as HTMLElement
  }

  let target: Element | null | undefined
  if (typeof option === 'function') {
    target = option(dialog)
  } else if (typeof option === 'string') {
    target = document_.querySelector(option)
  } else {
    target = option
  }

  if (!(target instanceof HTMLElement)) {
    const shown = typeof option === 'string' ? `"${option}"` : typeof option
    throw new TypeError(`bootstrap-runtime: a opção scrollLock (${shown}) não resultou num elemento HTML`)
  }

  return target
}

const lockTarget = (target: HTMLElement): void => {
  const existing = locks.get(target)
  if (existing) {
    existing.count++
    return
  }

  const page = isPage(target)
  const view = target.ownerDocument.defaultView ?? window
  // Página: a caixa do <html> cresce quando a barra some (offsetWidth). Elemento: a
  // barra fica dentro da caixa, e o que cresce é a área de conteúdo (clientWidth).
  const measure = (): number => (page ? target.offsetWidth : target.clientWidth)
  const contentLeft = (): number =>
    target.getBoundingClientRect().left + target.clientLeft + (page ? view.scrollX : 0)

  const hadClass = target.classList.contains(CLASS_NAME_OPEN)
  const overflow = {
    value: target.style.getPropertyValue('overflow'),
    priority: target.style.getPropertyPriority('overflow')
  }
  const initialWidth = measure()
  const viewportWidth = target.clientWidth
  const initialLeft = contentLeft()
  // Conteúdo fixo só acompanha a barra da página: dentro de um elemento com rolagem
  // própria, `position: fixed` continua preso à janela.
  const fixed = page ?
    SelectorEngine.find(SELECTOR_FIXED_CONTENT, target)
      .filter(element => !element.closest('dialog') && getComputedStyle(element).position === 'fixed' &&
        element.clientWidth >= viewportWidth)
      .map(element => ({ element, width: element.offsetWidth })) :
    []

  target.classList.add(CLASS_NAME_OPEN)
  target.style.setProperty('overflow', 'hidden', 'important')

  const width = Math.max(0, measure() - initialWidth)
  // RTL scrollbars can be on either side, depending on the browser and OS.
  const side = initialLeft > contentLeft() ? 'left' : 'right'
  const fixedChanges = fixed.map(item => ({
    element: item.element,
    width: Math.max(0, item.element.offsetWidth - item.width)
  }))

  // Finish geometry reads before applying spacing to avoid repeated layouts.
  const changes: StyleChange[] = []
  if (width > 0) {
    changes.push(getStyleChange(target, `padding-${side}`, width))
  }

  for (const item of fixedChanges) {
    if (item.width > 0) {
      changes.push(getStyleChange(item.element, `margin-${side}`, item.width))
    }
  }

  for (const { element, property, adjustedValue } of changes) {
    element.style.setProperty(property, adjustedValue, 'important')
  }

  locks.set(target, {
    count: 1,
    restore() {
      for (const { element, property, value, priority } of changes) {
        if (value) {
          element.style.setProperty(property, value, priority)
        } else {
          element.style.removeProperty(property)
        }
      }

      if (overflow.value) {
        target.style.setProperty('overflow', overflow.value, overflow.priority)
      } else {
        target.style.removeProperty('overflow')
      }

      if (!hadClass) {
        target.classList.remove(CLASS_NAME_OPEN)
      }
    }
  })
}

const unlockTarget = (target: HTMLElement): void => {
  const lock = locks.get(target)
  if (!lock) {
    return
  }

  lock.count--
  if (lock.count === 0) {
    locks.delete(target)
    lock.restore()
  }
}

const release = (owner: HTMLDialogElement): void => {
  const entry = owners.get(owner)
  if (!entry) {
    return
  }

  owners.delete(owner)
  if (entry.target) {
    unlockTarget(entry.target)
  }
}

const releaseUnusedLock = (): void => {
  // A removed or natively closed dialog must not keep a later lock alive.
  for (const [owner, { onDetach }] of owners) {
    if (!owner.isConnected) {
      release(owner)
      if (onDetach) {
        queueMicrotask(onDetach)
      }
    } else if (!owner.open) {
      release(owner)
    }
  }

  if (owners.size === 0) {
    observer?.disconnect()
    observer = null
  }
}

/**
 * Registra `owner` (um diálogo aberto) e trava `target`, se houver. `onDetach` roda se o
 * diálogo sair do DOM ainda aberto.
 */
const lockScroll = (owner: HTMLDialogElement, target: HTMLElement | null, onDetach?: () => void): void => {
  releaseUnusedLock()
  if (owners.has(owner)) {
    return
  }

  owners.set(owner, { target, onDetach })
  if (target) {
    lockTarget(target)
  }

  if (!observer) {
    // Native removal can end the modal without firing close.
    observer = new MutationObserver(releaseUnusedLock)
    observer.observe(owner.ownerDocument.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open']
    })
  }
}

const unlockScroll = (owner: HTMLDialogElement): void => {
  release(owner)
  releaseUnusedLock()
}

export { lockScroll, resolveScrollLock, unlockScroll }
export type { ScrollLockOption, ScrollLockTarget }
