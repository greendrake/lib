<script lang="ts">
// Placed by offsets rather than by a transform. A transformed element is the
// containing block for every position:fixed descendant, and a menu row may
// carry a control that places its own layer against the viewport (SelectBox's
// dropdown) — under the default translate that layer lands offset by the
// popper's own displacement, which on a bottom-anchored menu is most of the
// screen. Nothing else about the placement changes: Popper writes the same
// coordinates as top/left.
const popperOptions = { modifiers: [{ name: 'computeStyles', options: { gpuAcceleration: false } }] }

// The body, or the element filling the screen while one does, outside which nothing
// shows: a menu opened in a fullscreen video player, say. Asked on every show.
const appendTo = () => document.fullscreenElement ?? document.body

// Whether the trigger sits in fixed chrome — a bottom bar — which keeps its place
// while the page scrolls under it. The menu then keeps with it, positioned against
// the viewport as the trigger is (Popper's fixed strategy): placed against the
// page, it would scroll away from the bar it opened from, over content it is
// not part of.
const inFixedChrome = (element: Element): boolean => {
    for (let e: Element | null = element; e; e = e.parentElement) {
        if (getComputedStyle(e).position === 'fixed') return true
    }
    return false
}

// What the menu is placed against: its trigger, unless an element around it is
// marked data-menu-anchor — a bar whose cell holds the trigger, say. The menu
// then lines up with that element's edges, not the button's, while keeping to
// the trigger's height: it still opens right at the trigger, so the pointer
// crosses no gap on its way into the menu. Null leaves tippy on the trigger.
const anchoredRect = (trigger: Element): (() => DOMRect) | null => {
    const anchor = trigger.closest('[data-menu-anchor]')
    if (!anchor) return null
    return () => {
        const at = trigger.getBoundingClientRect()
        const along = anchor.getBoundingClientRect()
        return new DOMRect(along.left, at.top, along.width, at.height)
    }
}
</script>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { Tippy } from 'vue-tippy'

// tippy's instance, as the component hands it to its hooks.
type TippyInstance = Parameters<NonNullable<InstanceType<typeof Tippy>['$props']['onShow']>>[0]

const props = withDefaults(
    defineProps<{
        // Class(es) on the menu's content wrapper (`.Menubutton-Menu`); scope
        // per-instance *menu-item* styling here.
        menuClass?: string
        // Class(es) on the tippy box itself (the themed `.tippy-box`); scope
        // per-instance *box-level* styling here (overriding the shared HMenu
        // padding/min-width/background). Applied once on create — treat as static.
        boxClass?: string
        offset?: [number, number]
        // Pin the popper's width to the trigger element's measured width on
        // each open. Useful when the trigger is a styled box and the menu
        // should sit flush under it.
        matchTriggerWidth?: boolean
    }>(),
    {
        menuClass: '',
        boxClass: '',
        offset: () => [0, -1] as [number, number],
        matchTriggerWidth: false
    }
)

const menuClasses = computed(() => ['Menubutton-Menu', props.menuClass].filter(Boolean))

// The themed box element — tippy nests it as the popper's only child.
const getBox = (instance: TippyInstance) => instance.popper.firstElementChild as HTMLElement | null

const onCreate = (instance: TippyInstance) => {
    instance.popper.addEventListener('click', () => instance.hide())
    if (props.boxClass) getBox(instance)?.classList.add(...props.boxClass.split(' ').filter(Boolean))
}
// Whether the menu shows, wherever the pointer is: for the trigger to say so, as its
// aria-expanded. Tippy's own aria-expanded would land on its wrapper, not the trigger.
const open = ref(false)
// Returns nothing: a hook returning false cancels the hide.
const onHide = (): void => {
    open.value = false
}

const onShow = (instance: TippyInstance) => {
    open.value = true
    // Asked on every show, before the popper is placed: the same menu can sit
    // in the page at one time and in a fixed bar at another.
    instance.setProps({
        popperOptions: { ...popperOptions, strategy: inFixedChrome(instance.reference) ? 'fixed' : 'absolute' },
        getReferenceClientRect: anchoredRect(instance.reference)
    })
    if (!props.matchTriggerWidth) return
    // The HMenu theme applies min-width: 100px to tippy-box, which would
    // override a narrower trigger. Set both width and min-width on the box so
    // the override holds.
    const box = getBox(instance)
    if (!box) return
    const w = `${(instance.reference as HTMLElement).offsetWidth}px`
    box.style.width = w
    box.style.minWidth = w
}
</script>
<template>
    <Tippy :append-to="appendTo" :aria="{ content: null, expanded: false }" :arrow="false" theme="HMenu" :interactive="true" :offset="props.offset" :popper-options="popperOptions" placement="bottom-end" trigger="mouseenter click" :on-create="onCreate" :on-show="onShow" :on-hide="onHide">
        <slot name="main" :open="open" />
        <template #content>
            <div :class="menuClasses">
                <slot name="menuitems" />
            </div>
        </template>
    </Tippy>
</template>
<style lang="scss">
.Menubutton-Menu {
    a {
        display: flex;
        align-items: center;
    }
}
.tippy-box[data-theme~='HMenu'] {
    opacity: 1;
    border-radius: 0;
    padding: 0;
    transition: none;
    background: none;
    .tippy-content {
        padding: 0;
    }
    min-width: 100px;
}
</style>
