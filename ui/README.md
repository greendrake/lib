# @greendrake/ui

Vue 3 components for an app that has a design of its own. They bring the behaviour an interface needs — validation, focus, keyboard, touch, narrow screens — and take their colours, spacing and type from CSS custom properties the app defines.

```sh
bun add @greendrake/ui vue
```

## Why

Most of the work in an interface control is behaviour, and it shows only when it is missing. A modal has to keep Tab inside itself. A search box has to drop the answer to a query the user has already replaced.

Writing such controls in the app means writing the same details again in the next app. A styled component framework brings a look of its own, and an app that already has a design has to restyle it. A headless library supplies behaviour without styles, so the app still writes the styling of every component. The components here are finished in markup, layout and behaviour. Their look comes from CSS custom properties that the app defines once.

## Trade-offs

- **The app has to supply the look.** The custom properties listed under "Read with no fallback" have no defaults here, and five components show progress with a `spinner` class that the app styles. An app with no design tokens of its own has that work to do first, and a styled framework may suit it better.
- **Not a complete kit.** There is no date or time picker, no slider and no file input. `SelectBox` picks one value. Validation is one function per field: there is no schema, and a form's validity is a ref the app computes.
- **Not every component works from the keyboard.** `TabBar`'s tabs, `OptionSwitch`'s options, `ThumbnailGrid`'s tiles, the `Copy` icon and `Password`'s show/hide toggle are `div`s with click handlers. They take no focus and carry no ARIA role. `AsyncSearch`'s results carry roles, but the component binds no key that picks one.

## Overview

What the components take care of:

- **Modals stack.** Every open `Modal` joins one stack. Escape and history navigation close the top one only. Everything outside the top modal is `inert`, Tab wraps inside it, and closing returns focus to the element that had it before.
- **Narrow screens and touch.** Below 600px a `Modal` becomes a bottom sheet that drags down to close, `TabBar` becomes an accordion, and `AsyncSearch` shows its results over the screen below the field. On a touch device, `autofocus` and an opening modal do not focus a field: a field that takes focus by itself would bring up the on-screen keyboard before the user has asked to type.
- **Validation at the field.** A `TextField` with a `validator` keeps an invalid value out of its model. It says what is wrong when the user leaves the field, not while they type.
- **Async work shows its state.** `FormC` and `OptionSwitch` run a save through one state machine: an optional confirmation, the save in progress, and its success or failure. `AsyncSearch` drops the results of a query that has been replaced.
- **Every string is replaceable.** All user-facing text is in one `messages` object, which an app with translations sets in one call.

## Setup

`vue` is the peer dependency. [`@greendrake/util`](../util), [`@greendrake/domains`](../domains), [`@greendrake/scss-kit`](../scss-kit) and `vue-tippy` come in as dependencies.

The package ships TypeScript, SFC and SCSS source as it is: there is no build step and no `.d.ts`, and `exports` points at `src/main.ts`. The consuming app's bundler has to compile all three, as Vite does with its Vue plugin and a Sass compiler installed. The app's `vue-tsc` type-checks the components too. The SFCs are written against the `vueCompilerOptions` of `@greendrake/dev-config/tsconfig/vue.json`: `strictTemplates`, with `data-*` attributes allowed. A consumer installs [`@greendrake/dev-config`](../dev-config) as a dev dependency (`bun add --dev @greendrake/dev-config`), and its tsconfig extends that file:

```json
{
    "extends": "@greendrake/dev-config/tsconfig/vue.json",
    "include": ["src"]
}
```

The components are for the browser only: nothing here is written for server-side rendering.

## Styling contract

Component styles are SCSS inside the SFCs. They use `@greendrake/scss-kit` (breakpoints, z-index layers, icon masks, control mixins), which is resolved at compile time. Its README lists the custom properties those mixins read. Colours, spacing and typography come from CSS custom properties that the consuming app defines. `AsyncAction`, `AsyncSearch`, `TreeView`, `ThumbnailGrid` and `Lightbox` show progress by toggling a `spinner` class, which the app styles globally. `AsyncAction`, `AsyncSearch` and `TreeView` move and resize the spinner's `::before` pseudo-element; no component draws it. The app's `.spinner::before` has to be absolutely positioned, centred by negative margins, and spun by a `transform` animation.

Read with no fallback, so the app defines them:

| Property                                                                               | Read by                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--font-color`                                                                         | text throughout: `AsyncSearch`, `BottomNav`, `Checkbox`, `ContextMenu`, `InfoTip`, `Lightbox`, `Modal`, `Password`, `SearchField`, `SwitchRow`, `TreeView`                                         |
| `--background-color`                                                                   | `AsyncSearch` results, in the narrow panel and in the popper                                                                                                                                       |
| `--form-background`, `--form-background-hover`                                         | control backgrounds: `AsyncSearchResults`, `BottomNav`, `ContextMenu`, `SegmentedControl`, `TabBar`, `ThumbnailGrid`, `TreeView`                                                                   |
| `--input-background`                                                                   | `Checkbox` box                                                                                                                                                                                     |
| `--border-color`, `--border-color-light`, `--border-color-hover`                       | control and container borders; `--border-color-light` is also the `SplitPane` handle                                                                                                               |
| `--border-radius`                                                                      | `AsyncSearch`, `AsyncSearchResults`, `Checkbox`, `InfoBlock`, `ThumbnailGrid`                                                                                                                      |
| `--border-radius-pill`                                                                 | `SwitchRow` track                                                                                                                                                                                  |
| `--accent-color`                                                                       | active and checked states: `BottomNav`, `Checkbox`, `SegmentedControl`, `SwitchRow`, `TabBar`, toasts; the hovered `SplitPane` handle; `TreeView` drop targets; the `ThumbnailGrid` pager's slider |
| `--accent-contrast`                                                                    | `SegmentedControl` active segment text                                                                                                                                                             |
| `--warning-color`                                                                      | warning toasts, unless `--toast-background` is set                                                                                                                                                 |
| `--space-1` … `--space-5`                                                              | spacing                                                                                                                                                                                            |
| `--font-xs`, `--font-md`, `--font-lg`                                                  | `BottomNav` and `ThumbnailGrid` labels and the `InfoTip` mark (`--font-xs`); `FieldTip` and `InfoTip` tooltips (`--font-md`); `Modal` title (`--font-lg`)                                          |
| `--line-height-normal`                                                                 | `Password`                                                                                                                                                                                         |
| `--line-height-tight`                                                                  | `InfoBlock`                                                                                                                                                                                        |
| `--infoblock-line-color`                                                               | `InfoBlock` border                                                                                                                                                                                 |
| `--modal-background`, `--modal-border-radius`                                          | `Modal` window; `--modal-border-radius` also `Lightbox`                                                                                                                                            |
| `--bottomnav-height`, `--bottomnav-gap`, `--bottomnav-radius`, `--bottomnav-clearance` | `BottomNav` height, distance from the viewport's sides, corner radius and position (see `BottomNav`)                                                                                               |

Read with a local default:

| Property                                                                                                      | Read by                                                                                                                        | Default                                                                           |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `--checkbox-size`                                                                                             | `Checkbox` box                                                                                                                 | 24px, set on `.Checkbox`                                                          |
| `--switch-width`, `--switch-height`, `--switch-knob`                                                          | `Checkbox` with `switch`                                                                                                       | 40px / 24px / `calc(var(--switch-height) - 4px)`, set on `.Checkbox--switch`      |
| `--modal-box-shadow`, `--modal-backdrop-filter`, `--modal-window-backdrop-filter`, `--modal-button-min-width` | `Modal`                                                                                                                        | `none` / `none` / `none` / 64px                                                   |
| `--circular-progress-arc`, `--circular-progress-label`, `--circular-progress-track`                           | `CircularProgress`                                                                                                             | `#2ea043` / `#fff` / `#c2c6cc`                                                    |
| `--row-select-color`                                                                                          | `TreeView` selected rows; `SelectionBand` outline and fill                                                                     | `rgba(127, 127, 127, 0.32)`; `rgba(0, 123, 255, 0.4)` / `rgba(0, 123, 255, 0.08)` |
| `--tree-line-color`                                                                                           | `TreeView` connector lines                                                                                                     | `--border-color-light`                                                            |
| `--accent-color`, `--accent-contrast`                                                                         | `SegmentedControl` focus ring, outer and inner                                                                                 | `currentColor` / `transparent`                                                    |
| `--font-color-muted`                                                                                          | `SelectBox` placeholder; `BottomNav` inactive tabs and the `InfoTip` mark                                                      | `--vs-text-color`; `--font-color`                                                 |
| `--bottomnav-clearance`                                                                                       | end padding of the `AsyncSearch` narrow panel                                                                                  | `--safe-area-inset-bottom`                                                        |
| `--frosted-opacity`, `--frosted-blur`, `--frosted-saturate`                                                   | `BottomNav` background, through scss-kit's `frosted`                                                                           | 70% / 16px / 180%                                                                 |
| `--safe-area-inset-*`                                                                                         | toast layer and `SelectBox` menu (top); `Modal` sheet and `AsyncSearch` narrow panel (bottom); `BottomNav` sides (left, right) | 0px                                                                               |
| `--max-content-width`                                                                                         | `TheWrap` width cap                                                                                                            | `none`                                                                            |
| `--tippy-background-color`, `--border-radius`                                                                 | `FieldTip` validation tips, `InfoTip` tooltips                                                                                 | `#5335e8` / 4px                                                                   |
| `--toast-color`, `--toast-background`                                                                         | toasts                                                                                                                         | `#fff`; `--accent-color` (`--warning-color` for the warning variant)              |
| `--color-attention-fill`, `--color-attention-contrast`                                                        | `BottomNav` badge                                                                                                              | `--accent-color` / `#fff`                                                         |
| `--password-toggle-color`                                                                                     | `Password` show/hide toggle                                                                                                    | `green`                                                                           |
| `--copy-hover-color`, `--copy-done-color`                                                                     | `Copy` icon, while hovered and once copied                                                                                     | `orange` / `green`                                                                |
| `--vs-*`                                                                                                      | `SelectBox` (see the component)                                                                                                | per property                                                                      |

Breakpoint: "narrow" is `@greendrake/scss-kit`'s 600px boundary; `Modal`, `TabBar` and `AsyncSearch` switch presentation below it. The boundary is compiled in: the app cannot set it.

Tooltips: `FieldTip`, `InfoTip`, `MenuButton`, `ContextMenu` and `AsyncSearch` use `vue-tippy`. Each ships the styles of the tippy theme it uses (`tip` for the first two, `HMenu`, `ContextMenu`, `asyncSearchResults`); no global tippy.js stylesheet is loaded or required.

## Messages

Every user-facing string is in one reactive `messages` object (`UiMessages`). `configureUiMessages(overrides: Partial<UiMessages>)` merges overrides in; call it at boot and again on locale change.

```ts
import { configureUiMessages } from '@greendrake/ui'

configureUiMessages({ cancel: 'Abbrechen', nothingFound: 'Nichts gefunden' })
```

Keys and defaults: `loading` "Loading", `ok`, `cancel`, `close`, `clear`, `retryCountdown` "Error. Retrying in {seconds}" (`{seconds}` is substituted at render time), `nothingFound`, `searchResults`, `search`, `create`, `refresh`, `delete`, `deleting`, `newTab`, `copied`, `clickToCopy`, `invalidEmail` "Not a valid email address", `selectOption` "Select an option", `aboutThis` "About this", the names of `Lightbox`'s buttons: `previous` "Previous", `next` "Next", the names of `ThumbnailGrid`'s pager controls: `firstPage` "First page", `previousPage`, `nextPage`, `lastPage`, `page` "Page" (the slider), `goToPage` "Go to page" (the field), and the names of its file icons: `fileImage` "Image", `fileVideo`, `fileAudio`, `fileDocument`, `fileSpreadsheet`, `filePresentation`, `fileArchive`, `fileOther` "File".

`uiStrings` is `{ namespace: 'ui', messages, configure: configureUiMessages, named: { seconds: '{seconds}' } }`, for an i18n layer that loads translations into packages like this one. `namespace` is the section of the app's message catalogue that holds these strings, under the keys above. `configure` applies them. `named` lists the placeholders the layer must leave untranslated.

`configurableMessages(defaults)` gives another package the same arrangement for its own strings. It returns `{ messages, configure }`, where `messages` is reactive and starts as `defaults`. The `@greendrake/ui/messages` entry exports this module alone. It is for code that has to load without the components, such as a module under `bun test`, which compiles no SFC.

## Form controls

### TextField

`v-model: string` — always a string, `''` when blank. Renders an `<input>` (`type` is passed through), a `<textarea>` for `type="textarea"`, or the `richEditor` component for `type="rich"`.

Props: `type` (default `'text'`), `placeholder`, `ariaLabel` (defaults to the placeholder), `id` (set on the input, so `focusIn(id)` and `<label for>` reach it), `autofocus` (pointer devices only, and only when nothing else holds focus), `validator?: (v: string) => true | string`, `validateOnBlur` (default `true`), `richEditor?: Component`. Exposes `focus()`.

Validation: while the typed value fails `validator`, the model is `''`. When the field loses focus holding a non-empty invalid value, the message the validator returned shows as a tooltip on the input (`FieldTip`). Typing dismisses it. Inside a form that provides `validationScopeKey` (see below), blur validation is skipped when focus leaves the form entirely.

`TextField` has no rich-text editor of its own: `richEditor` is how the app passes one in. When `type === 'rich'`, the component passed in is rendered in place of the input. Any component will do that takes the same string `v-model` and accepts `ariaLabel`. The prop is read once at setup, and `type="rich"` without it throws.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Field, TextField } from '@greendrake/ui'

const slug = ref('')
const slugRule = (v: string): true | string => /^[a-z0-9-]+$/.test(v) || 'Lowercase letters, digits and dashes only'
</script>
<template>
    <Field label="Slug">
        <TextField v-model="slug" :validator="slugRule" placeholder="my-page" />
    </Field>
</template>
```

### Password

`v-model: string`. Password input with a show/hide toggle that keeps the caret where it was. Props: `autofocus`, `minLength` (default 1), `id` (set on the wrapper, so `FieldTip` can anchor on `#<id>`; the inputs are `#<id> input`).

### Email

`v-model: string`. `TextField` with `type="email"` and a validator backed by `isEmailValid` from `@greendrake/domains`; the failure message is `messages.invalidEmail`. Props: `placeholder`, `autofocus`, `id`, `validateOnBlur`. Other attributes fall through to the `TextField`.

### Checkbox

`v-model: boolean`. Props: `label`, `switch` (iOS-style sliding switch instead of a tick box), `disabled`, `indeterminate` (the tick box shows a dash, neither ticked nor unticked, whatever the value: a folder's box when only some of its files are ticked). Sizing via `--checkbox-size` / `--switch-*` (see Styling contract).

### CurrencyInput

`v-model: string | null` — the normalised amount (no thousands separators, `precision` decimals) or `null` when empty; the input itself shows separators as the user types. Props: `symbol` (rendered before the amount), `hideSymbol`, `precision` (default 2), `forceDecimals`, `doNotShowZeroDecimals`, `min` (input rejects values below it), `placeholder`, `ariaLabel`, `autofocus`, `disabled`.

### Field

Caption + control column. Props: `label`; `group` wraps the slot in a `role="group"` named by the label (for a set of controls); `unlabelable` leaves the caption as plain text (for a control a `<label>` cannot bind to, e.g. a contenteditable). Without either, the slot renders inside a `<label>` so the caption is the control's accessible name. Default slot.

### FieldTip

`FieldTip(source: Ref<string | false>, target: string | Ref<HTMLElement | ComponentPublicInstance | null>): void` — binds a manually-triggered tippy tooltip (theme `tip`) to an element or element id: setting `source` to a string shows it as text, `false` hides it; user dismissal resets `source` to `false`. Call it from `setup`; it cleans up on unmount.

`useFieldTip(value: WatchSource, target): Ref<string | false>` is the usual case: a tip about what the user entered, such as the server refusing it. It creates the source, binds it to `target`, and returns it. Set the source to a message to show it. Any change of `value` hides the tip, because the message was about the value as it stood.

`<InfoTip text="…" />` — a small "?" button whose `text` shows in a tooltip (theme `tip`) on hover, on focus, and on a tap where there is no hover; its accessible name is `messages.aboutThis`. Place it beside a field's `<label>`, not inside: within one it would become the control the label names.

### validationScopeKey

`InjectionKey<Ref<HTMLElement | null>>`. A form component provides a ref to its root element under this key; descendant `TextField`s then skip blur validation when focus leaves that element (e.g. the user clicks elsewhere without finishing the form).

## Form submission

### FormC

A `<form>` whose submit button also shows the form's status. A state machine drives it. With no submission under way, the state is `invalid`, `dirty` or `saved`, derived from `refs.valid` and `refs.dirty` (a missing ref counts as `true`). A submission puts the form through states of its own: `confirm` → `inprogress` → `success` | `error`. `confirm`, `success` and `error` last 2000ms, and then the state is derived from the refs again. `inprogress` lasts until the action settles. The root carries the classes `form form-<state>`, and the button carries `button button-<state>`. The button is disabled unless the state is `dirty` or `confirm`.

Props: `action?: () => Promise<unknown> | unknown`, `askToConfirm` (first submit enters `confirm`, the next one submits), `refs?: { dirty?: Ref<boolean>; valid?: Ref<boolean> }`, per-state button labels `savedText`, `dirtyText`, `invalidText`, `confirmText`, `inprogressText`, `successText`, `errorText` (a missing label shows the raw state name), `noContent` (empty button, state via classes only), `tryPersistently` (retries `action` until it succeeds via `Retrier` from `@greendrake/util`, showing `messages.retryCountdown` in the button between attempts), `successTimeout` (`true`/unset → 2000ms; a number → that many ms; `false` → skip the success state). Default slot holds the fields.

### AsyncAction

Button (or `tag="a"`) for a one-shot async action: label switches between `labelDirty` / `labelDone` / `labelInProgress`, the element disables itself while the promise is pending, with a `spinner` class meanwhile. Props: `promiseMaker: () => Promise<void>` (required), `labelDirty` (required), `labelDone`, `labelInProgress`, `isDirty`, `isValid`, `showSpinner` (default `true`), `type` (default `'button'`), `tag` (default `'button'`). Exposes `run()`.

### useAsyncAction, errorMessage

`useAsyncAction(fn)` keeps the state of an action button that the page writes in its own markup. It returns `{ acting, error, notice, run }` (`AsyncActionState<Args>`). A call to `run(...args)` while `acting` is ignored. Otherwise `run` clears `error` and `notice` and awaits `fn(...args)`. If `fn` resolves to a string, that string becomes the `notice`. If `fn` rejects, the rejection's message goes into `error`. The failure is shown where the action was taken, so `fn` makes a silent call: one that reports its failure nowhere else. When only one of several buttons may act at a time, the buttons share one `useAsyncAction`: `fn` takes a parameter, and each button passes its variant to `run`.

```vue
<script setup lang="ts">
import { useAsyncAction } from '@greendrake/ui'

const save = useAsyncAction(async () => {
    await saveThing(draft.value) // reports its failure to nobody else
    return 'Saved'
})
</script>
<template>
    <button :disabled="save.acting.value" @click="save.run()">Save</button>
    <span v-if="save.notice.value">{{ save.notice.value }}</span>
    <span v-if="save.error.value" class="error">{{ save.error.value }}</span>
</template>
```

`errorMessage(e)` turns a caught value into text: an `Error` gives its message, and anything else is stringified.

### OptionSwitch

`v-model: T` (`T extends string | number | boolean`). Radio-style switch: clicking an option runs `saveHandler` through the same state machine as `FormC` (optionally with a confirm step) and updates the model on success. Props: `options: OptionsArray<T> | OptionsMap<T>` (required; array entries are bare values or `[value, title]` tuples, the map form is `Map<value, title>`), `label`, `requireConfirmation`, `disabledOptions: T[]`, `saveHandler?: (value: T) => Promise<void> | void`. Emits `click(event)`. A slot named after `String(value)` adds markup to that option. Classes: `.OptionSwitch` gets `saving` / `error`; options get `current`, `confirm`, `disabled`. A model value outside `options` throws at setup.

### SegmentedControl

`v-model: string` (required). Pill-shaped radio group backed by real radio inputs. Props: `options: SegmentedOption[]` (`{ value, label }`), `ariaLabel` (names the group; makes the container an explicit `radiogroup`).

## Search

### SearchField

`v-model: string`. Text input with search icon, clear button and Escape-to-clear. Prop `debounce?: boolean | number | ((value: string) => number)` delays model updates: `true` → 600ms, a number → that many ms, a function → decided per keystroke from the value about to be set. Also `placeholder`, `autofocus`. Exposes `flush(): boolean` — puts the typed value in the model immediately, dropping any pending update; returns whether the model changed. `class`/`style` go to the root, every other attribute to the inner input.

### AsyncSearch

`SearchField` plus a list of results. Props: `search: SearchFunction` (required), `placeholder`, `autofocus`, `itemComponent?: Component | null` (rendered per result with a `data` prop; the default renderer shows `htmlTitle` via `v-html`), `searchKey?: unknown` (re-runs the current query when it changes), `minQueryLength` (default 3). Emits `result(data: SearchResultItem)` when a result is picked, and does nothing else: what follows is up to the component using it. It may navigate, or call the exposed `clear()` (empties the query) or `hide()` (dismisses the results popper and keeps the query). Slots: `resultsFooter` (strip under the list), `empty` (replaces the "nothing found" row). Enter searches the current input immediately. The response to a query that has since been replaced is dropped.

```ts
type SearchFunction = (query: string, isSearching: Ref<boolean>) => Promise<SearchResultItem[]>
interface SearchResultItem {
    id: string
    htmlTitle?: string // trusted/escaped markup; used by the default renderer only
    [key: string]: unknown
}
```

`isSearching` is handed to the function so that it can drive the field's spinner for exactly the duration of its call. On a wide viewport the results show in a tippy popper anchored under the field (theme `asyncSearchResults`). Below the narrow breakpoint they fill the viewport, from the field's bottom edge down. Their end is padded by `--bottomnav-clearance`, so a `BottomNav` floats over them and the last result scrolls clear of it. A field inside a `Modal` is the exception: there the results stay inside the modal.

## Modals

### Modal

Centred dialog, or a bottom sheet with drag-to-dismiss below the narrow breakpoint. Teleported to `body`; attributes (e.g. `class`) go to the teleported root. The consumer shows and hides the modal (`v-if`): `ok` and `cancel` are emits only.

Props: `title` (titled header with an explicit close), `closable` (X in the toolbar), `expandable` (full-viewport toggle), `buttons` (default `true`), `okLabel` / `cancelLabel` (default `messages.ok` / `messages.cancel`), `okDisabled`, `hideOk`, `hideCancel`, `mainClass` (class on the content area), `initialFocus: 'field' | 'dialog'` (default `'field'`; see the stack). Emits `ok`, `cancel`. Slots: default (content), `buttons` (replaces the button row), `ok` and `cancel` (button contents). Exposes `rootEl` and `windowEl`, the dialog window.

A `<form>` in the default slot gets a stacked layout. Its direct `div` children are spaced apart, and its labels become blocks. Its text, email and password inputs, its textareas and its `Password` fields take the full width. A `button[type="submit"]` directly inside the form is hidden. Keep it so that Enter submits the form: the visible button is OK, which emits `ok`.

The modal stack is module-level and automatic: every mounted `Modal` registers in it.

- Escape and `popstate` close the top-most modal only, through its `cancel` emit.
- Everything outside the top-most modal's root is made `inert`. Tab wraps inside the modal, and focus that lands outside it is moved back in.
- Initial focus goes to the first field. It goes to the dialog itself for `initialFocus="dialog"`, and on touch devices, where a focused field would bring up the on-screen keyboard.
- Closing returns focus to the element that had it when the modal opened.
- Body scroll is locked while any modal is open.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Modal, TextField } from '@greendrake/ui'

const props = defineProps<{ rename: (title: string) => Promise<void> }>()
const open = ref(false)
const title = ref('')
const save = async (): Promise<void> => {
    await props.rename(title.value)
    open.value = false
}
</script>
<template>
    <button type="button" @click="open = true">Rename</button>
    <Modal v-if="open" title="Rename" :ok-disabled="!title" @ok="save" @cancel="open = false">
        <TextField v-model="title" placeholder="New title" />
    </Modal>
</template>
```

### ModalOnClick

Trigger element plus a `Modal` around the `content` slot. The default slot is the trigger (`tag`, default `'a'`; `id`, `type`, `ariaLabel` and other attributes go to it); `modalClass` and `modalTestid` (its `data-testid`) go to the modal. The `Modal` props `title`, `okLabel`, `cancelLabel`, `okDisabled`, `hideOk`, `closable`, `expandable`, `buttons` are forwarded as given, unset ones keeping `Modal`'s defaults. Emits `click(event)` and `open` when the trigger is clicked. `ok` is re-emitted without closing the modal, so an async submit handler can keep it open on failure and close it on success through the exposed `onCancel()`. `cancel` closes the modal and is then re-emitted. Exposes `open(event)`, `onCancel()`.

### ConfirmDialog

A `Modal` that puts an action to the user before it runs. Props: `title` (the action's name: the heading and the OK label), `message` (what the action does), `run: () => Promise<unknown>` (the action). OK runs it, with the button disabled while it runs, and emits `close` once it is done. Cancel emits `close` too. An action that fails leaves the dialog open: its failure is reported wherever the action reports it.

### Lightbox

A `Modal` that shows one item of a sequence at a time and steps to the item before or after it. `Gallery` steps through an array it is handed up front. That does not work for a sequence the app loads as the user reaches it, such as the items of a paged list. Nor does it work for a sequence the app orders by its own state, such as a table's current sort. `Lightbox` therefore leaves the sequence to its parent. It tells the parent which way the user steps, and the parent decides which item comes next. It can also show the item's details beside its picture.

Props: `media: GalleryItem | null` (the item's image or video; `null` for none), `title` (a header with a close button; without it, a close button shows alone in the window's corner), `hasPrevious`, `hasNext`. The default slot is the aside: content shown beside the media. Emits `previous`, `next`, `cancel`, and `contextmenu(event)` for a right-click on the item, its media or its aside. The browser's own menu shows unless the parent cancels the event, as `ContextMenu`'s `open` does.

- **Stepping.** The previous and next buttons, ArrowLeft/ArrowRight and horizontal swipes emit `previous` or `next`, but only where `hasPrevious` or `hasNext` allows. The buttons sit at the browser window's left and right edges, whatever the window's size, so they stay in place while the items stepped through size the window differently. Their accessible names are `messages.previous` and `messages.next`.
- **Closing.** A swipe past either end, a tap outside the media, the buttons, the aside and the header, or a click on an image emits `cancel`.
- **Layout.** With both media and an aside, the media is on the left and the aside on its right, at a fixed width. The aside is as tall as the media's area. In a window at the media's own size, that area is at least 20rem tall. Whatever does not fit scrolls, so the aside never sets the window's height: content arriving in it later does not resize the window. Below the narrow breakpoint, the aside goes under the media at its own height, and the window scrolls both. An aside without media is a plain window sized by its content.
- **Window size.** The window is sized to the media. Media that fits in the browser window, together with the aside, shows at its own size, and the window is just big enough to house it, its caption and the aside. Where the lightbox steps, it must also leave room for the buttons on either side. Media that does not fit gets a window filling the browser window, and it is scaled down to fit there. A resize of the browser window decides again. While the media loads, the window fills the browser window.

Each new `media` is loaded anew, even one with the same URL as the item before it. Class hooks: `Lightbox`, `Lightbox--media` and `Lightbox--aside` (what it shows), `Lightbox--own-size`, `Lightbox__caption`, `Lightbox__aside`, `Lightbox__nav--previous` and `Lightbox__nav--next`.

### Gallery

A `Lightbox` that steps through an array of images and videos. Props: `items: GalleryItem[]` (`{ url, alt?, caption?, video? }`; `video` plays the item, with controls, instead of showing it as an image), `startIndex` (default 0). Emits `cancel`. It has no aside. Everything else (stepping, closing, the window's size) is `Lightbox`'s.

`galleryItem(file: MediaFile, alt: string): GalleryItem | null` is the item a file shows as. An image of a type browsers display shows as an image, as does a file of unknown type (`mime: null`, a bare image URL). A video plays. Any other file gives `null`: the gallery cannot show it. Its parts are exported too: `mediaType(file)` is the file's type alone, lower-cased and without parameters (`null` when unknown), and `displayedImage(type)` tells whether browsers display images of the type.

```ts
interface MediaFile {
    url: string
    mime: string | null // null: unknown
}
```

## Menus and selects

### MenuButton

Hover/click dropdown built on `vue-tippy`'s `Tippy` (theme `HMenu`, placement `bottom-end`). It is appended to `body`, or to the fullscreen element while there is one. A menu whose trigger sits inside a fixed-position element, such as a bottom bar, is positioned against the viewport, so it stays with the trigger while the page scrolls. A menu whose trigger sits inside an element marked `data-menu-anchor` lines up with that element's edges instead of the trigger's, while still opening at the trigger's height. `BottomNav` marks itself so. Both are checked each time the menu opens. Any click inside the menu closes it. Slots: `main` (trigger; slot prop `open`, whether the menu shows, for the trigger's `aria-expanded`), `menuitems` (menu content, wrapped in `.Menubutton-Menu`). Props: `menuClass` (on the wrapper), `boxClass` (on the tippy box, applied once on create), `offset` (default `[0, -1]`), `matchTriggerWidth` (sets the popper's width to the trigger's).

### ContextMenu

A menu at the pointer in place of the browser's own, built on `vue-tippy`'s `Tippy` (theme `ContextMenu`), appended to `body`. Prop `items: ContextMenuItem[]` (`{ label, run: () => unknown }`), rendered as `role="menuitem"` buttons. Exposes `open(event: MouseEvent)`. Call it from a `contextmenu` listener: it cancels the browser's menu and shows this one at the event's point. Choosing an item closes the menu and runs the item. A press outside the menu closes it, and so does any key. Escape closes the menu alone: a `Modal` the menu shows over stays open. Place it inside the element it serves: a press there closes it too.

### SelectBox

`v-model: T | null` (`T extends string | number`; `null` = no selection, shows the placeholder). Single-select dropdown with keyboard support: arrows, Enter, and Escape, which closes the menu without closing a modal the control sits in. Props: `options: SelectBoxOption<T>[]` (`{ value, label, disabled?, depth? }` — `depth` indents the option in the menu), `placeholder` (default `messages.selectOption`), `ariaLabel`, `clearable`, `searchable` (type-to-filter input while open), `disabled`, `htmlLabel` (labels via `v-html`; trusted content only). Emits `pick(value)` on every menu selection, including re-picking the current one. Exposes `open()`. The menu is positioned against the viewport, flips upward or limits its height when a fixed element, such as a bottom bar, would cover it, and follows scroll and on-screen-keyboard changes.

Styled through `--vs-*`, each with a fallback: `--vs-height` (unset → auto), `--vs-padding` (`4px 8px`), `--vs-line-height` (`normal`), `--vs-border` (`1px solid #e4e4e7`), `--vs-border-radius` (`4px`), `--vs-input-bg` (`#fff`), `--vs-text-color` (`inherit`), `--vs-menu-height` (`200px`), `--vs-menu-bg` (`#fff`), `--vs-option-padding` (`8px 12px`), `--vs-option-text-color` (`--vs-text-color`), `--vs-option-hover-color` (`#dbeafe`), `--vs-option-selected-color` (`#93c5fd`), `--vs-option-selected-text-color` (`inherit`).

## Tabs

### TabBar

Props: `tabs: TabDef[]` (`{ id, label, closable? }`), `modelValue: string | null`, `closable` (default `false`; per-tab `closable` overrides). Emits `update:modelValue(id)`, `close(id)`. The default slot renders a panel under the strip; below the narrow breakpoint the strip becomes a vertical accordion with the panel directly under the active tab.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { TabBar, type TabDef } from '@greendrake/ui'

const tabs: TabDef[] = [
    { id: 'general', label: 'General' },
    { id: 'security', label: 'Security' }
]
const active = ref<string | null>('general')
</script>
<template>
    <TabBar v-model="active" :tabs="tabs">
        <GeneralPane v-if="active === 'general'" />
        <SecurityPane v-else-if="active === 'security'" />
    </TabBar>
</template>
```

### TabPanels

`TabBar` over one panel at a time, with the tabs given as data. Prop `tabs: TabPanel[]`. `v-model:active` is the open tab's id. Left unbound, the component keeps it itself and starts on the first tab. The strip and the panel render as two root nodes, so the parent's layout places them.

A `TabPane` is a `TabDef` plus a `Pane`: the `component` to render and the `props` it gets. A `TabPanel` is a `TabPane` with an optional `keepAlive`. A panel with `keepAlive` keeps its state while another tab shows. Any other panel is unmounted when the user switches away.

```ts
interface Pane {
    component: Component
    props?: Record<string, unknown>
}
interface TabPane extends TabDef, Pane {}
interface TabPanel extends TabPane {
    keepAlive?: boolean
}
```

## Toasts

`showToast(options: ToastOptions): ToastHandle` — imperative top-centre toast, rendered without an app context (callable from stores and plain modules). Toasts raised together stack in order.

```ts
interface ToastOptions {
    content: string | VNode // text, or a VNode with its handlers already bound
    variant?: 'accent' | 'warning' // default 'accent'
    hideOnClick?: boolean // default true: dismissed by the next key press / pointer down outside the toast layer
    blocking?: boolean // must be answered: an overlay holds the page until the toast goes, and no interaction elsewhere dismisses it
    onHidden?: () => void
}
```

```ts
import { showToast } from '@greendrake/ui'

showToast({ content: 'Saved' })
const failure = showToast({ content: 'Upload failed', variant: 'warning', hideOnClick: false })
failure.destroy()
```

## Layout

### TheWrap

Page shell. The `top` slot and the default slot (the routed content) stretch, and the `bottom` slot is pushed to the bottom of the viewport on short pages. A lone child (e.g. a splash) is centred vertically. The width is capped by `--max-content-width`.

### BottomNav

Bottom tab bar for narrow viewports; the app hides it on wide ones. It floats over the content. The content stays visible through the bar, blurred (scss-kit's `floating-panel`). The active tab sits on an opaque highlight in `--form-background-hover`, so its accent label keeps its contrast whatever lies beneath the bar. Props: `tabs: BottomNavTab[]` and `link: Component`. A tab that navigates is rendered as `link`, which is given the tab's `to`. Pass the app's router link: `RouterLink` from `vue-router`, or any component taking a `to`. Emits `select(id)`. Default slot is a trailing cell for page actions.

```ts
interface BottomNavTab {
    id: string
    label: string
    to?: string // the link's destination; omit for a tab that opens or closes an overlay instead of navigating; it renders as a button, reports clicks through `select`, and sets `aria-expanded` from `active`
    active: boolean // the app owns the route → tab mapping
    badge?: number
}
```

Per-tab icons are the app's: style `.BottomNav__icon--<id>` with a `mask-image`.

Four custom properties shape and place the bar, and the app sets all four. `--bottomnav-radius` rounds its corners, and those of the active tab's highlight. `--bottomnav-height` is the bar's height. `--bottomnav-gap` is its distance from the viewport's sides, to which the side safe-area insets are added. `--bottomnav-clearance` is the distance from the viewport's bottom edge to the bar's top edge. The space under the bar has to clear a phone's home indicator. Content that must stay out from under the bar reserves the clearance too:

```css
:root {
    --bottomnav-radius: 16px;
    --bottomnav-height: 56px;
    --bottomnav-gap: 12px;
    --bottomnav-clearance: calc(var(--bottomnav-height) + max(env(safe-area-inset-bottom, 0px), var(--bottomnav-gap)));
}
```

### SplitPane

Two panes side by side. Dragging the handle between them resizes the start pane. Props: `initialWidth` (default 150) and `minWidth` (default 100), both the start pane's. Slots: `start`, `end`. Each pane is a flex column whose children grow to fill it, and the start pane scrolls its overflow. Without an `end` slot (e.g. a conditional `<template v-if="…" #end>`) the start pane spans the whole width and no handle renders.

### useRenderedResize

`useRenderedResize(target, onResize)` calls `onResize` once the element in the `target` ref is first rendered, and again whenever its size changes, until the component unmounts. It is for a component that lays itself out by its own size, such as a grid fitting as many tiles as it has room for.

A plain `ResizeObserver` also fires when the element stops being rendered. That happens when it is hidden under `display: none`, or when `KeepAlive` takes its component out of the document while another tab shows. The element then reads as zero-sized, and a component sizing itself by it would throw away its layout. When it is rendered again, it would come back as if new. `useRenderedResize` does not call `onResize` while the element is not rendered, so the component keeps the layout it had.

```ts
const grid = ref<HTMLElement | null>(null)
useRenderedResize(grid, () => (columns.value = Math.floor(grid.value!.clientWidth / 120)))
```

### Splash, Loading

`Splash` centres its default slot (logo) above a `Loading` indicator, covering its positioned ancestor. `Loading` renders `messages.loading` with animated dots.

## Tree

### TreeStore

A tree that loads level by level is often shown in more than one place at once: two panels over the same hierarchy, or a picker beside an editor. If each view loads and caches its own levels, an edit made in one view leaves the others showing the old tree until they reload. Telling every other view what to reload couples each view to all the others. A `TreeStore` holds the tree's data once instead, and every view renders from it. A change is taken into the store once, and every view over the store follows it.

The store holds what its source holds. It is never changed ahead of the source. After a change has been made at the source, the code that made it hands the store a `TreeChange`: the levels to fetch anew, and the nodes the change deleted. The store fetches those levels, then applies the whole change in one step. A node that is held both before and after the change, such as one moved from one level to another, therefore keeps its loaded children and stays expanded in every view.

What it costs: each change fetches its levels again, rather than patching the levels in memory. The code making changes has to name the levels a change touches. A store fits trees loaded on demand; a tree held whole in memory needs none.

`createTreeStore(loader: TreeLoader, idField: string): TreeStore`. The loader fetches one level: a node's children, or the root level for `null`. `idField` names the field holding each node's id.

- A held node is one that a loaded level holds, or a pinned one. `node(id)` reads a held node, `level(parent)` a loaded level's nodes (`undefined` while not loaded), and `idOf(node)` a node's id.
- `parentsOf(id)` lists the loaded levels holding a node: the parents it shows under, and `null` for the root level. `trunk(id)` is the nodes from the top down to a held node, through each node's first parent.
- `load(parent)` loads a level that is not loaded yet. `loading(parent)` tells whether a level is being fetched.
- `refresh(change)` fetches the change's `levels` that are loaded, or whose node is held, and skips the others. The root level, which has no node, is fetched only when it is loaded. Once every fetch has settled, the change applies in one step: its `gone` nodes leave every level and are forgotten, the fetched levels replace the held ones, and the store collects what nothing reaches.
- Collection keeps the nodes that the root level and the pinned nodes reach through the loaded levels. Every other node is forgotten, with every level under it. A node with two parents stays while either parent's level holds it.
- `patch(record)` merges a record of a held node into it, keeping the fields the record lacks, such as `expandable`. Use it when a node's own fields change and the levels do not.
- `refreshAll(node)` takes in a change of what every node shows, such as a new way of labelling them. It fetches every loaded level anew. The loader fetches whole levels only, so each pinned node is fetched through `node`, a function that fetches one node by its id. Everything fetched is applied in one step, as `refresh` does.
- `pin(node)` holds a node outside any level: the top node of a view that shows one node's subtree, when no loaded level holds that node. Pins count, so `unpin(id)` releases the node once it has been unpinned as often as it was pinned. A pinned node that a refresh names as gone is forgotten anyway.
- `revision` bumps when a refresh or a patch changes what the store holds. Placing a level that was not loaded counts as a change, since it settles its node's `expandable`. `rootsRevision` bumps on every refresh naming the root level, whether that level is loaded or not, and on every `refreshAll`. Watch them to refetch data that derives from the tree. A `load` bumps neither.

```ts
interface TreeNode {
    expandable: boolean
    [key: string]: unknown // must include [idField]
}
type TreeNodeId = string | number
type TreeLoader = (parentId: TreeNodeId | null) => Promise<TreeNode[]> // null → root level
interface TreeChange {
    levels?: (TreeNodeId | null)[]
    gone?: TreeNodeId[]
}
```

```ts
const store = createTreeStore(parent => api.children(parent), 'id')
await api.move(node, from, to)
await store.refresh({ levels: [from, to] })
await api.remove(node, parent)
await store.refresh({ levels: [parent], gone: [node] })
```

### TreeView

Lazy tree over a `TreeStore`, rendered as one flat list of visible nodes. The view keeps its own state alone: which nodes are expanded, which are selected, the open input and the drag. Props: `store: TreeStore` (required), `root?: TreeNodeId` (the node shown alone at the top, which the store holds; absent, the store's root level shows, loaded on mount), `labelField` (default `'title'`), `editField` (the field a rename edits; default `labelField`), `multiSelect` (default `true`), `draggable` (default `false`), `dropType?: string`, `onRename?: (node: TreeNodeId, value: string) => Promise<void>`, `onAddChild?: (parent: TreeNodeId, value: string) => Promise<void>`. `v-model:selected: TreeNodeId[]`. Children load into the store on first expand. Selection uses `useSelection`: click selects, Shift extends a range over the visible list, Ctrl/Cmd toggles; the list is focusable, the arrows move the cursor (Shift extending the range) and Ctrl/Cmd+A selects all. A node the store no longer holds leaves the selection, and the expanded nodes. A right-click focuses its row. If the row's node is not selected yet, it becomes the only one selected. Then `contextmenu(event)` is emitted, and the consumer opens its menu.

A node may have several parents. It then shows under each of them, and each such row is an occurrence of the node. Rows are keyed by their path from the top, while loaded children, expansion and selection stay per node. Once a node's children are loaded, they decide whether its row expands, and the `expandable` that came with the node in its parent's level is ignored. The cursor's row is the focused occurrence (`aria-current`).

In-place editing:

- With `onRename`, double-clicking a label turns it into an input holding the node's `editField`.
- With `onAddChild`, `addChild()` opens an empty input, last under the focused row.
- Enter trims the value and hands it to the callback: a rename's value if it has changed, a new child's if it is not empty. The input closes once the callback resolves. A rejection leaves it open.
- Escape discards the input, and so does moving focus out of it.
- Keys typed in the input stay there: they do not reach the tree.

Exposed:

- `expand(nodeId)` expands a node wherever it shows, loading its children into the store first.
- `focused` is the focused occurrence while its row is visible, and `null` otherwise.
- `addChild()`, described above.

With `draggable`, a row can be dragged onto another row. A drop on the target row's upper third lands before it, a drop on its lower third after it, and a drop on the middle inside it. A row cannot be a target if its path passes through the dragged node: that rules out every occurrence of the node and every row under one. While hovered, the target row carries `data-drop` (`before` | `inside` | `after`). The drop emits `move`. The consumer carries the move out and refreshes the store afterwards.

With `dropType`, a drag from outside the tree can be dropped onto a row, if its `dataTransfer` carries data of that type. Such a drag drops inside the row, with the effect its source allows, and the row carries `data-drop="inside"` while hovered. The drop emits `drop(node, event)`: the row's node, and the drop event, whose data the consumer reads.

```ts
interface TreeOccurrence {
    node: TreeNodeId
    parent: TreeNodeId | null // null: at the top level
}
type TreeMove = { node: TreeNodeId; from: TreeNodeId | null } & ({ position: 'inside'; to: TreeNodeId } | { position: 'before' | 'after'; to: TreeNodeId | null; relativeTo: TreeNodeId })
```

## Thumbnails

### ThumbnailGrid

Paged multi-select grid of thumbnails. Props: `loader: ThumbnailGridLoader` (required), `filters` (reloads from the first page when it changes), `thumbnail: (item) => MediaFile | null` (required: the file an item's tile shows, null for none; `MediaFile` is under `Gallery`), `titleField` (default `'title'`), `idField` (default `'id'`), `draggable` (default `false`). A page is as many tiles as the grid's area holds in full rows, measured from its layout; a resize that changes that number reloads, at the page holding the first tile shown. A grid that is not rendered keeps its page: hidden under `display: none`, or kept aside by `KeepAlive` while another tab shows (`useRenderedResize`). One mounted while not rendered loads its first page once it is. Give the grid a height (a flex item, say): a page fills it and never scrolls. `v-model:selected: Array<string | number>`. Tiles are picked as in a file manager, through `useSelection`: a click selects its tile alone, Ctrl/Cmd+click adds or removes the tile, and Shift+click selects the tiles from the last one picked to the one clicked, in page order. A selection band (`SelectionBand`) dragged over the tiles selects the tiles it touches in place of the selection; with Ctrl/Cmd or Shift held, it adds them to the selection. A click on the background, outside any tile, clears the selection, unless Ctrl/Cmd or Shift is held. The selection only holds tiles on the page shown. A load drops the ids of items that are not on the new page. Double-clicking a tile emits `open` with its item; the tile is left as the double-click's first click left it. Right-clicking a tile selects it alone, unless it is selected already, and emits `tilecontextmenu(items, event)`: the items of the selection, in page order, for a `ContextMenu` to open at the event. With `draggable`, the tiles are HTML-draggable. Dragging a tile selects it the same way, and emits `tiledragstart(items, event)` with the items of the selection, for the consumer to fill in the drag's `dataTransfer`. A band then starts only on the background (the padding, the gaps between tiles and the space below them), because a press on a tile starts a drag. Exposes `reload()`, which reloads the page shown (or the last page there is, once the page is past the items left), and `removeItems(ids)`, which takes items out of the page and out of the selection without a reload. It is also an `ItemStepper`: it places its items among all there are, not just those on the page, and brings one into sight by turning to its page.

The pager below the tiles has a slider across its width, from the first page at the left to the last at the right. Dragging it shows the page it points at in the page field, and releasing it goes to that page. Under the slider are buttons to the first, previous, next and last pages, and the page field beside the number of pages. A page number typed into the field is gone to on Enter or when the field loses focus. A number that is no page is replaced with the page shown. The range of items shown, out of the total, is at the pager's end.

A tile shows its file as an image when the file's type is one a browser displays (JPEG, PNG, GIF, WebP, AVIF, SVG, BMP), or when its type is unknown, as for a bare image URL. Any other file shows as an icon of its kind: image, video, audio, document, spreadsheet, presentation, archive, or a plain file. The kind comes from the MIME type. The icons are `@greendrake/scss-kit`'s `file` icons. A tile with no file is left blank.

```ts
type ThumbnailGridItem = Record<string, unknown> // read through idField, titleField and thumbnail
interface ThumbnailGridLoaderParams {
    offset: number
    limit: number
    [key: string]: unknown // the filters, spread in
}
type ThumbnailGridLoader = (params: ThumbnailGridLoaderParams, loading: Ref<boolean>) => Promise<{ data: ThumbnailGridItem[]; total: number }>
```

## Selection

### ItemStepper

A viewer that shows one item at a time, such as a `Lightbox`, steps through the items of the view it was opened from. It follows the view's own order, and covers every item the view lists, not only those in sight. Only the view knows that sequence. A grid knows which page holds each item. A table knows the order it sorted its rows into. So the view implements the stepping, and the viewer calls it. The view follows each step: the item stepped to comes into sight and is selected alone, so that closing the viewer leaves the user at that item. `ThumbnailGrid` implements it.

```ts
interface ItemStepper<T> {
    // The place, among all the items the view lists, of one it holds; null for one it does not.
    placeOf(id: string | number): number | null
    // How many items the view lists.
    total(): number
    // Brings the item at the place into sight, loading what is needed, selects it alone, and resolves to it.
    bring(place: number): Promise<T>
}
```

The viewer works with places. It takes the place of the item it opens with (`placeOf`), and offers a step either way while the place moved to lies within `0 … total() - 1`. To step, it asks the view to `bring` the item at the new place. It keeps the place, not the item's id, because a place stays good while the view swaps the page or buffer it holds. Once the view has moved to the next run of items, the item shown may no longer be among those held. Once the view has changed under the viewer, for example by losing items, the viewer can use `placeOf` to ask whether the view still holds the item shown. `total()` reads the view's reactive state, so a computed calling it updates as the view changes.

A view that holds a run of its items, such as a page or a buffer, can build its stepper with `itemStepper(view: SteppedView<T>)`. The view gives:

- the items it holds (`held`);
- the place of the first of them among all there are (`start`);
- `total`;
- each item's key (`keyOf`);
- `load(place)`, which loads the run of items holding a place that those held do not;
- `show(item, place)`, which brings an item it holds into sight and selects it alone.

`bring` loads the run first whenever the place lies outside the items held. That includes a run that has shrunk since it loaded because items were taken out of it, which a check by page or buffer alone would miss.

### useSelection

`useSelection<Id extends string | number>(items: Ref<Record<string, unknown>[]> | ComputedRef<...>, idField: string, { keyField?: string, multi?: MaybeRefOrGetter<boolean>, model?: Ref<Id[]> })` — multi-selection over a flat, ordered list. The selection holds ids (`items[i][idField]`). The cursor is a row, and so is the anchor that ranges extend from. Rows are addressed by `items[i][keyField]` (default `idField`). The two fields differ when one item shows in several rows, as a tree node under two parents does. With `multi` off (it defaults to `true`), every pick and move selects one row. A `model` array, such as a component's `v-model`, mirrors the selection both ways: the selection starts as the model holds, and each follows the other's changes. Returns:

- `selected: Set<Id>` (shallowReactive);
- `cursor: ShallowRef<string | number | null>`: the cursor's row key. Setting it moves the cursor and nothing else;
- `getId(index)`;
- `replace(key)`: selects that row alone, and puts the cursor and the anchor on it;
- `selectOnly(ids)`: selects those ids alone, leaving the cursor and the anchor;
- `pick(key, event: MouseEvent)`: a pointer's pick. Shift selects the range from the anchor (with no anchor in the list, it toggles), Ctrl/Cmd toggles the row, and a plain pick replaces;
- `onKeyDown(event: KeyboardEvent): number`: Ctrl/Cmd+A selects all. ArrowUp/ArrowDown move the cursor and select its row alone, or with Shift the range from the anchor to it. Returns the cursor's new index, for the caller to scroll into view, or -1.

`RowSelect`, `TreeView` and `ThumbnailGrid` are built on it.

### RowSelect

`RowSelect<Id>(items, idField, onReorder?: (orderedIds: Id[]) => void)` — pointer-driven selection for a component that renders a `<table>`: click / Ctrl / Shift row selection via `useSelection`, a selection band (below) that selects the rows it touches, and, when `onReorder` is given, drag-to-reorder of rows via `useRowReorder` (below). A drag leaves the selection as the press found it. Returns `{ selected, containerRef, band, reorder, marks, onPointerDown, onKeyDown }`. Bind `containerRef` to the table's container, and attach `onPointerDown` / `onKeyDown` to it as listeners. Render `<SelectionBand :band="band" />` inside the container. `reorder` and `marks` are `useRowReorder`'s. Interactive descendants (`a`, `button`, inputs, `[role="button"]`) are left alone.

### useRowReorder

`useRowReorder<T>(containerRef, items: () => readonly T[], onReorder: (items: T[]) => void)` — drag-to-reorder of the rows of the `<tbody>` inside `containerRef`, one row per item, in the items' order. It moves one row at a time, with the pointer, and has no keyboard counterpart. Returns:

- `onPointerDown(event: PointerEvent)`: the container's press listener for a table whose rows a drag moves and nothing else does. A press on a row starts a drag of it (below), unless it lands on one of the row's links, buttons or form controls; it selects no text.
- `start(press: PointerEvent, fromIndex: number, onDrag?: () => void)`: call it from the press on the row at `fromIndex`, for a container whose presses do more than drag rows. A press of the primary mouse or pen button becomes a drag once the pointer has moved 5px; a touch scrolls instead. `onDrag` runs as the drag begins. The release hands `onReorder` the items with the row's item moved to the gap the pointer was nearest, unless that leaves it in its place. A cancelled drag, or one the component's unmount ends, moves nothing.
- `reorder: RowReorderState` (`{ active, fromIndex, toIndex }`), reactive: whether a drag is on, the dragged row's index, and the gap it would drop into, from 0 above the first row to the row count below the last.
- `marks(index)`: the attributes to bind on row `index` (`v-bind="marks(i)"`). While a drag is on, the dragged row has `data-dragged`, and the row the gap borders has `data-drop`: `before` it, or `after` the last row. scss-kit's `drop-marks` mixin styles them.
- `rowAt(element)`: the index of the row an element is in, or -1.
- `rows()`: the items' row elements.

### SelectionBand

The rectangle a drag draws to select the items it touches, as `RowSelect` and `ThumbnailGrid` have it. A press of the primary mouse or pen button starts it, once the pointer has moved 5px. A touch scrolls instead, and so does a press on the container's scrollbar. The band runs from the press to the pointer, and the selection follows it until the button is released.

`<SelectionBand :band="band" />` draws a band from its state (`{ active, left, top, width, height }`). Render it inside the band's container, and give the container a position (`relative`) so that it places the band. The coordinates are the container's content coordinates, so the band scrolls with the content. The band is filled and outlined with `--row-select-color`.

## Misc

- `InfoBlock` — a notice set apart by a border in `--infoblock-line-color` and by the `info` icon. An `actions` slot stacks controls beneath the message.
- `SwitchRow` — an on/off switch shaped as a row (`v-model`, `label`, `title`). It is an `<a role="switch">`, so that it can sit among menu items. Its layout comes from the class its parent gives it.
- `CircularProgress` — SVG ring, prop `progress: number` (0–100, clamped), `role="progressbar"`; prop `label` replaces the percentage text (e.g. seconds left); colours via `--circular-progress-track` / `--circular-progress-arc` / `--circular-progress-label`.
- `RefreshButton` — a button showing the `refresh` icon, named `messages.refresh` (`aria-label` and tooltip). Its click is the parent's listener.
- `Copy` — click-to-copy icon for `value: string`; `showValue` renders the value beside it, and the default slot replaces how it shows there, while the text copied stays `value`; a `copied` class marks success for 2s. Title is `messages.clickToCopy`.
- `copyTextToClipboard(text: string): Promise<void>` — `navigator.clipboard.writeText`; requires a secure context.
- `downsizeImage(file: File, opts?: { maxDimension?: number; maxSizeKB?: number; minQuality?: number }): Promise<File>` — re-encodes an oversized image as JPEG, scaling to `maxDimension` (2000) and stepping quality down until under `maxSizeKB` (1024) or `minQuality` (0.2). Non-images, files within both limits, and undecodable files pass through untouched.
- `scrollToTop()` — `window.scroll({ top: 0 })`.
- `focusIn(el: string | HTMLElement | null, selector?: string)` — focuses the element with that id, or the first `selector` match inside `el`, unless it already has focus.
- `TOUCH_PAN_SLOP_PX` — 10; the distance in pixels a touch must move before it counts as a directional gesture; exported so that other components that handle touch gestures use the same value.
- `capturePointer(event: PointerEvent)` — captures the pointer to `event.currentTarget`, so a drag keeps tracking it outside the element; a pointer already released is a no-op.
- `useWidthDrag(minWidth: MaybeRefOrGetter<number>): WidthDrag` — a width dragged by a handle at its end edge, never below `minWidth`. Returns `{ active, start(event, width, set), move(event), end() }`: attach `start` to the handle's `pointerdown` (it captures the pointer and drags from `width`, passing each new width to `set`), `move` to `pointermove`, `end` to `pointerup` and `pointercancel`; `active` is true while a drag is in progress. `SplitPane` uses it.
