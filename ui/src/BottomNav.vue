<script lang="ts">
export interface BottomNavTab {
    id: string
    label: string
    // Where this tab navigates to, handed to the `link` component as its `to`.
    // Omit for a tab that acts on the app shell instead of navigating — an
    // overlay whose existence is a property of the viewport, not of the URL.
    // Such a tab renders as a button and reports its state through `select` +
    // aria-expanded rather than aria-current.
    to?: string
    // Marks this tab active. The app owns the mapping (a tab usually covers a
    // family of routes, not one path), so it is a plain flag, not a matcher.
    active: boolean
    // Optional attention count rendered as a badge on the tab icon.
    badge?: number
}
</script>
<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{
    tabs: BottomNavTab[]
    // What a navigating tab renders as: the app's router link (vue-router's
    // RouterLink, or any component taking a `to`).
    link: Component
}>()
const emit = defineEmits<{ select: [id: string] }>()
</script>
<template>
    <!-- Bottom tab bar for narrow viewports, floating over the content. Apps
         style the per-tab icon via the .BottomNav__icon--<id> class hook
         (mask-image pattern) and hide the bar on wide viewports. The badge is a
         sibling of the masked icon, not a child — a mask clips its
         descendants. -->
    <nav class="BottomNav" data-menu-anchor>
        <component :is="tab.to ? link : 'button'" v-for="tab in tabs" :key="tab.id" :to="tab.to" :type="tab.to ? undefined : 'button'" class="BottomNav__tab" :class="{ 'BottomNav__tab--active': tab.active }" :aria-current="tab.to && tab.active ? 'page' : undefined" :aria-expanded="tab.to ? undefined : tab.active" @click="tab.to || emit('select', tab.id)">
            <span class="BottomNav__glyph" aria-hidden="true">
                <span class="BottomNav__icon" :class="`BottomNav__icon--${tab.id}`"></span>
                <span v-if="tab.badge" class="BottomNav__badge">{{ tab.badge }}</span>
            </span>
            <span class="BottomNav__label">{{ tab.label }}</span>
        </component>
        <!-- Trailing cell for something that is not navigation: a page's own
             actions, which on a narrow viewport have nowhere else persistent to
             live. Empty on every page that offers none, and the tabs take the
             whole bar then — so a page with actions narrows them, which is the
             cost of not reserving a cell nothing usually fills. A menu opened
             from it lines up with the bar's edge (data-menu-anchor, see
             MenuButton), not its button's. -->
        <slot />
    </nav>
</template>
<style lang="scss">
@use '@greendrake/scss-kit' as *;
// A bar floating over the content, which stays in view through it, blurred.
// Its top edge lies --bottomnav-clearance above the viewport's bottom edge: the
// band below the bar is what it floats on, and the app sizes that band — to
// clear the home indicator, say. The sides keep the gap, with the safe-area
// insets of a phone held sideways added.
.BottomNav {
    position: fixed;
    left: calc(var(--bottomnav-gap) + var(--safe-area-inset-left, 0px));
    right: calc(var(--bottomnav-gap) + var(--safe-area-inset-right, 0px));
    bottom: calc(var(--bottomnav-clearance) - var(--bottomnav-height));
    z-index: z('nav');
    box-sizing: border-box;
    display: flex;
    height: var(--bottomnav-height);
    // The active tab's highlight sits inset within the bar, its corners rounded
    // as the bar's are.
    padding: var(--space-1);
    border-radius: var(--bottomnav-radius);
    @include floating-panel;
    &__tab {
        flex: 1 1 0;
        // Holds the tab to its share of the bar however long its label, which
        // the label's own clipping below depends on.
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        color: var(--font-color-muted, var(--font-color));
        text-decoration: none;
        // A tab is a link or, when it opens a shell overlay, a button — which
        // arrives with a UA background, border and font of its own, and keeps the
        // default cursor where the link has the hand.
        background: none;
        border: none;
        border-radius: var(--bottomnav-radius);
        font: inherit;
        &--active {
            color: var(--accent-color);
            // Opaque, on the raised-control tone: what lies beneath the bar
            // shows through the bar, never through the label the accent
            // paints, which keeps its contrast against this in either mode.
            background: var(--form-background-hover);
            .BottomNav__icon {
                background-color: var(--accent-color);
            }
        }
    }
    &__glyph {
        position: relative;
        width: 24px;
        height: 24px;
    }
    &__icon {
        @include icon-base;
        display: block;
        width: 100%;
        height: 100%;
        mask-position: center center;
        background-color: var(--font-color-muted, var(--font-color));
    }
    &__badge {
        position: absolute;
        top: -6px;
        right: -10px;
        background: var(--color-attention-fill, var(--accent-color));
        color: var(--color-attention-contrast, #fff);
        border-radius: 999px;
        padding: 0 5px;
        font-size: 11px;
        line-height: 16px;
        min-width: 16px;
        text-align: center;
    }
    &__label {
        font-size: var(--font-xs);
        line-height: 1;
        // One line, always: a label that wrapped would lift its icon off the
        // line the other tabs' icons sit on. One too long for its cell is cut
        // short instead — visibly only; its accessible name stays whole.
        max-width: 100%;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        // Follow the tab's own colour (muted when inactive, accent when active),
        // against any page-wide rule that colours `a span`.
        color: inherit;
    }
}
</style>
