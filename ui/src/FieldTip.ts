// The declaration has to reach every program that compiles this file — this
// package's own check, a sibling package, an app, an outside consumer — and a
// path reference is what travels with the source. The rule's advice does not
// apply: an `import` cannot carry an ambient wildcard module declaration.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./styles.d.ts" />
import { ref, watch, onUnmounted, type Ref, type ComponentPublicInstance, type WatchSource } from 'vue'
import { useTippy } from 'vue-tippy'
// Self-contained box/arrow styling for these tips, scoped to the `tip` theme applied
// below; no global tippy.js stylesheet is needed.
import './Tip.scss'

type Tooltip = ReturnType<typeof useTippy>
type Target = string | Ref<HTMLElement | ComponentPublicInstance | null>

const getElement = (target: Target): HTMLElement | null => {
    if (typeof target === 'string') {
        return document.getElementById(target)
    }
    const val = target.value
    if (val === null) {
        return null
    }
    return '$el' in val ? (val.$el as HTMLElement) : val
}

// Binds a manually-triggered tippy tooltip to a field element, driven by a
// reactive content source: setting it to a string shows the tip (as text —
// tip messages are plain strings by contract), setting it to false hides it.
// The tip also resets the source to false when dismissed by the user, so the
// field can re-trigger it later.
const FieldTip = (toWatchRef: Ref<string | false>, targetRef: Target): void => {
    let tooltip: Tooltip | undefined

    onUnmounted(() => {
        if (tooltip && !tooltip.state.value.isDestroyed) {
            tooltip.destroy()
        }
    })

    watch(toWatchRef, content => {
        const el = getElement(targetRef)
        if (!content && tooltip) {
            tooltip.destroy()
        } else if (content && el) {
            tooltip = useTippy(el, {
                content,
                theme: 'tip',
                trigger: 'manual',
                interactive: true,
                showOnCreate: true,
                onHidden: () => {
                    toWatchRef.value = false
                }
            })
        }
    })
}

export default FieldTip

// A field's tip about the value in it — a refusal of what was entered — which
// editing the value takes back: the source FieldTip binds, set to show a
// message, cleared whenever `value` changes.
export const useFieldTip = (value: WatchSource, target: Target): Ref<string | false> => {
    const tip = ref<string | false>(false)
    FieldTip(tip, target)
    watch(value, () => {
        tip.value = false
    })
    return tip
}
