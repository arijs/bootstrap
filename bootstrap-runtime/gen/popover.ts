/**
 * --------------------------------------------------------------------------
 * Bootstrap popover.ts
 * Licensed under MIT (https://github.com/twbs/bootstrap/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

import Tooltip, { type TooltipConfig } from './tooltip.js'
import EventHandler, { type BootstrapEvent } from './dom/event-handler.js'
import type { TemplateContentEntry } from './util/template-factory.js'
import { popover as N_popover, popoverArrow as N_popoverArrow, popoverBody as N_popoverBody, popoverHeader as N_popoverHeader } from '#bootswatch-names'
import { sel } from './runtime/names.js'

/**
 * Constants
 */

const NAME = 'popover'

const SELECTOR_TITLE = sel(N_popoverHeader)
const SELECTOR_CONTENT = sel(N_popoverBody)
const SELECTOR_DATA_TOGGLE = '[data-bs-toggle="popover"]'

const EVENT_CLICK = 'click'
const EVENT_FOCUSIN = 'focusin'
const EVENT_MOUSEENTER = 'mouseenter'

type PopoverConfig = TooltipConfig & {
  content: string | Element | ((...args: any[]) => string | Element) | null
}

const Default: PopoverConfig = {
  ...Tooltip.Default,
  content: '',
  offset: [0, 8],
  placement: 'right',
  template: `<div class="${N_popover}" role="tooltip">` +
    `<div class="${N_popoverArrow}"></div>` +
    `<h3 class="${N_popoverHeader}"></h3>` +
    `<div class="${N_popoverBody}"></div>` +
    '</div>',
  trigger: 'click'
}

const DefaultType = {
  ...Tooltip.DefaultType,
  content: '(null|string|element|function)'
}

/**
 * Class definition
 */

class Popover extends Tooltip {
  protected declare _config: PopoverConfig

  // eslint-disable-next-line no-useless-constructor -- narrows the config param type
  constructor(element?: string | Element | null, config?: Partial<PopoverConfig> | null) {
    super(element, config)
  }

  // Getters
  static override get Default(): PopoverConfig {
    return Default
  }

  static override get DefaultType(): Record<string, string> {
    return DefaultType
  }

  static override get NAME(): string {
    return NAME
  }

  // Overrides
  protected override _isWithContent(): boolean {
    return Boolean(this._getTitle() || this._getContent()) || this._hasNewContent()
  }

  // Private
  protected override _getContentForTemplate(): Record<string, TemplateContentEntry> {
    return {
      [SELECTOR_TITLE]: this._getTitle(),
      [SELECTOR_CONTENT]: this._getContent()
    }
  }

  protected _getContent(): string | Element | null {
    return this._resolvePossibleFunction(this._config.content)
  }
}

/**
 * Data API implementation - auto-initialize popovers
 */

const initPopover = (event: BootstrapEvent): void => {
  const target = (event.target as Element).closest(SELECTOR_DATA_TOGGLE)
  if (!target) {
    return
  }

  // Lazily create the instance. The instance's own `_setListeners()` registers
  // the appropriate listeners on the element for the configured triggers
  // (click/focus/hover), so we don't toggle or call `_enter` here — doing so
  // would duplicate handlers and leave stale state on `_activeTrigger`.
  const popover: any = Popover.getOrCreateInstance(target)

  // Prevent default for click events to avoid navigation (e.g. <a href="#">),
  // but only when a click toggles the popover. A hover or focus popover must
  // keep the default action of its link, checkbox, or submit button.
  if (event.type === 'click' && popover._getTrigger().split(' ').includes('click')) {
    event.preventDefault()
  }
}

export default Popover
export type { PopoverConfig }

/**
 * Data API (atributos `data-bs-*`) deste componente, registrada em `root` (padrão:
 * `document`). Importar o módulo não registra nada; chame uma vez por raiz.
 */
const dataApiRoots = new WeakSet<Document | Element>()

export function enableDataApi(root: Document | Element = document): void {
  if (dataApiRoots.has(root)) {
    return
  }

  dataApiRoots.add(root)
  // Auto-initialize popovers on first interaction for click, hover, and focus triggers
  EventHandler.on(root, EVENT_CLICK, SELECTOR_DATA_TOGGLE, initPopover)

  EventHandler.on(root, EVENT_FOCUSIN, SELECTOR_DATA_TOGGLE, initPopover)

  EventHandler.on(root, EVENT_MOUSEENTER, SELECTOR_DATA_TOGGLE, initPopover)
}
