/**
 * --------------------------------------------------------------------------
 * Bootstrap index.ts
 * Licensed under MIT (https://github.com/twbs/bootstrap/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

export { default as Alert } from './alert.js'
export { default as Button } from './button.js'
export { default as Carousel } from './carousel.js'
export { default as Collapse } from './collapse.js'
export { default as Combobox } from './combobox.js'
export { default as Datepicker } from './datepicker.js'
export { default as Dialog } from './dialog.js'
export { default as Menu } from './menu.js'
export { default as NavOverflow } from './nav-overflow.js'
export { default as Drawer } from './drawer.js'
export { default as Strength } from './strength.js'
export { default as OtpInput } from './otp-input.js'
export { default as Popover } from './popover.js'
export { default as Range } from './range.js'
export { default as ScrollSpy } from './scrollspy.js'
export { default as Tab } from './tab.js'
export { default as Toast } from './toast.js'
export { default as Toggler } from './toggler.js'
export { default as Tooltip } from './tooltip.js'

import { enableDataApi as enableAlert } from './alert.js'
import { enableDataApi as enableButton } from './button.js'
import { enableDataApi as enableCarousel } from './carousel.js'
import { enableDataApi as enableCollapse } from './collapse.js'
import { enableDataApi as enableCombobox } from './combobox.js'
import { enableDataApi as enableDatepicker } from './datepicker.js'
import { enableDataApi as enableDialog } from './dialog.js'
import { enableDataApi as enableMenu } from './menu.js'
import { enableDataApi as enableNavOverflow } from './nav-overflow.js'
import { enableDataApi as enableDrawer } from './drawer.js'
import { enableDataApi as enableStrength } from './strength.js'
import { enableDataApi as enableOtpInput } from './otp-input.js'
import { enableDataApi as enablePopover } from './popover.js'
import { enableDataApi as enableRange } from './range.js'
import { enableDataApi as enableScrollSpy } from './scrollspy.js'
import { enableDataApi as enableTab } from './tab.js'
import { enableDataApi as enableToast } from './toast.js'
import { enableDataApi as enableToggler } from './toggler.js'
import { enableDataApi as enableTooltip } from './tooltip.js'

/**
 * Data API de todos os componentes, registrada em `root` (padrão: `document`).
 * Cada módulo também exporta o seu `enableDataApi`, para registrar só o que usa.
 */
export function enableDataApi(root: Document | Element = document): void {
  enableAlert(root)
  enableButton(root)
  enableCarousel(root)
  enableCollapse(root)
  enableCombobox(root)
  enableDatepicker(root)
  enableDialog(root)
  enableMenu(root)
  enableNavOverflow(root)
  enableDrawer(root)
  enableStrength(root)
  enableOtpInput(root)
  enablePopover(root)
  enableRange(root)
  enableScrollSpy(root)
  enableTab(root)
  enableToast(root)
  enableToggler(root)
  enableTooltip(root)
}
