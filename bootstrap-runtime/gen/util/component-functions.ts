/**
 * --------------------------------------------------------------------------
 * Bootstrap util/component-functions.ts
 * Licensed under MIT (https://github.com/twbs/bootstrap/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

import type BaseComponent from '../base-component.js'
import EventHandler, { type BootstrapEvent } from '../dom/event-handler.js'
import SelectorEngine from '../dom/selector-engine.js'
import { isDisabled } from './index.js'
import { _2xlDownDialogFullscreen as N__2xlDownDialogFullscreen, _2xlDrawer as N__2xlDrawer, alert as N_alert, dialog as N_dialog, disabled as N_disabled, drawer as N_drawer, lgDownDialogFullscreen as N_lgDownDialogFullscreen, lgDrawer as N_lgDrawer, mdDownDialogFullscreen as N_mdDownDialogFullscreen, mdDrawer as N_mdDrawer, smDownDialogFullscreen as N_smDownDialogFullscreen, smDrawer as N_smDrawer, toast as N_toast, xlDownDialogFullscreen as N_xlDownDialogFullscreen, xlDrawer as N_xlDrawer } from '#bootswatch-names'
import { sel } from '../runtime/names.js'
import { rootElement } from '../runtime/theme.js'

// bootstrap-runtime: alvo do `data-bs-dismiss` por componente; os nomes saem do módulo de nomes
const SELECTOR_DISMISS_TARGET: Record<string, string> = {
  'alert': sel(N_alert),
  'dialog': `${sel(N_dialog)}, :is(${sel(N__2xlDownDialogFullscreen)}, ${sel(N_lgDownDialogFullscreen)}, ${sel(N_mdDownDialogFullscreen)}, ${sel(N_smDownDialogFullscreen)}, ${sel(N_xlDownDialogFullscreen)})`,
  'drawer': `${sel(N_drawer)}, :is(${sel(N__2xlDrawer)}, ${sel(N_lgDrawer)}, ${sel(N_mdDrawer)}, ${sel(N_smDrawer)}, ${sel(N_xlDrawer)})`,
  'toast': sel(N_toast)
}

interface EventActionData {
  targets: HTMLElement[]
  event: BootstrapEvent
}

const enableDismissTrigger = (root: Document | Element, component: typeof BaseComponent, method = 'hide'): void => {
  const clickEvent = `click.dismiss${component.EVENT_KEY}`
  const name = component.NAME
  const usesNativeDialog = name === 'dialog' || name === 'drawer'

  EventHandler.on(root, clickEvent, `[data-bs-dismiss="${name}"]`, function (event) {
    if (['A', 'AREA'].includes(this.tagName)) {
      event.preventDefault()
    }

    if (isDisabled(this)) {
      return
    }

    // Responsive variants replace the base class with a breakpoint-prefixed one, such
    // as `lg:drawer`, which `.${name}` cannot match
    const target = SelectorEngine.getElementFromSelector(this) ||
      this.closest(dismissTarget(name))
    if (!target || (usesNativeDialog && !(target instanceof HTMLDialogElement))) {
      return
    }

    const instance: any = component.getOrCreateInstance(target)

    // Method argument is left, for Alert and only, as it doesn't implement the 'hide' method
    instance[method]()
  })
}

type EventActionCallback = (data: EventActionData & { instances: BaseComponent[] }) => void

const eventActionOnPlugin = (root: Document | Element, Plugin: typeof BaseComponent, onEvent: string, stringSelector: string, method: string, callback: EventActionCallback | null = null): void => {
  eventAction(root, `${onEvent}.${Plugin.NAME}`, stringSelector, data => {
    const instances = data.targets.filter(Boolean).map(element => Plugin.getOrCreateInstance(element))
    if (typeof callback === 'function') {
      callback({ ...data, instances })
    }

    for (const instance of instances) {
      (instance as any)[method]()
    }
  })
}

const dismissTarget = (name: string): string => {
  const selector = SELECTOR_DISMISS_TARGET[name]
  if (selector === undefined) {
    throw new Error(`bootstrap-runtime: ${name} sem alvo de dismiss em SELECTOR_DISMISS_TARGET`)
  }

  return selector
}

const eventAction = (root: Document | Element, onEvent: string, stringSelector: string, callback: (data: EventActionData) => void): void => {
  const selector = `${stringSelector}:not(${sel(N_disabled)}):not(:disabled)`
  EventHandler.on(root, onEvent, selector, function (event) {
    if (['A', 'AREA'].includes(this.tagName)) {
      event.preventDefault()
    }

    const selector = SelectorEngine.getSelectorFromElement(this)
    const targets = selector ? SelectorEngine.find(selector, rootElement(root)) : [this as HTMLElement]

    callback({ targets, event })
  })
}

// Data APIs start on `DOMContentLoaded`, which has already fired when Bootstrap loads after the
// page (an `import()` once the page is shown, a playground like StackBlitz that runs its script
// last), so the callback also runs right away once the document is parsed. A script deferred to
// the end of parsing runs it both times: the callback must be safe to repeat.
const onDocumentReady = (eventName: string, callback: () => void): void => {
  EventHandler.on(document, eventName, callback)

  if (document.readyState !== 'loading') {
    callback()
  }
}

export {
  enableDismissTrigger,
  eventActionOnPlugin,
  onDocumentReady
}
