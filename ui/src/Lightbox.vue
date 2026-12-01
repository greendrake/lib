<script lang="ts">
const SWIPE_THRESHOLD = 50

// A nav button's size, and its distance from the browser window's edge: the
// stylesheet takes them as custom properties.
const NAV_SIZE = 36
const NAV_INSET = 8
const navStyle = { '--lightbox-nav-size': `${NAV_SIZE}px`, '--lightbox-nav-inset': `${NAV_INSET}px` }
</script>
<script setup lang="ts">
// One item at a time in a Modal: its media (an image or a video), the content
// the host slots in beside it (the aside), or both — the media to the left,
// the aside to its right, under it below the narrow breakpoint. Which items
// come before and after is the host's: Lightbox tells it which way the user
// steps — by the nav buttons, the arrow keys or a horizontal swipe — where the
// host has an item that way. A swipe past either end, a tap outside the
// media, the nav buttons, the aside and the header, or a click on an image
// closes it.
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import Modal from './Modal.vue'
import type { GalleryItem } from './media'
import { messages } from './messages'

const props = defineProps<{
    /** The item's image or video; null for none, the aside alone showing. */
    media: GalleryItem | null
    /** Heads the window, beside its close button; absent, the close button shows alone, over the window's corner. */
    title?: string
    hasPrevious: boolean
    hasNext: boolean
}>()

const emit = defineEmits<{
    previous: []
    next: []
    cancel: []
    /** A right-click on the item: its media or its aside. */
    contextmenu: [event: MouseEvent]
}>()

// The items shown, counted: each re-creates the media element, so that its
// load fires for every item, one showing the file before it too.
const entry = ref(0)
const loading = ref(props.media !== null)

// The size of the window at the media's own size: measured once the media has
// loaded, the window laid out so for it (`measuring`); null until then.
const ownSize = ref<{ width: number; height: number } | null>(null)
const measuring = ref(false)
const viewport = reactive({ width: window.innerWidth, height: window.innerHeight })
const onResize = () => Object.assign(viewport, { width: window.innerWidth, height: window.innerHeight })

watch(
    () => props.media,
    media => {
        entry.value++
        loading.value = media !== null
        ownSize.value = null
    }
)

// The media at its own size, the window just big enough to house it and the
// aside, where the browser window houses that — beside the nav buttons, with a
// gap, where it steps; else, as while it loads, the window filling the browser
// window and the media scaled down to fit in it.
const room = computed(() => viewport.width - (props.hasPrevious || props.hasNext ? 2 * (NAV_SIZE + 2 * NAV_INSET) : 0))
const ownSized = computed(() => measuring.value || (ownSize.value !== null && ownSize.value.width <= room.value && ownSize.value.height <= viewport.height))

// The media element shown. One taken out — of an item stepped away from, or of
// a lightbox closed — goes on loading, and fires its load all the same.
const mediaEl = ref<HTMLElement | null>(null)

function onLoaded(e: Event) {
    if (e.target !== mediaEl.value) return
    loading.value = false
    measuring.value = true
}

// The window laid out for the media at its own size, measured once rendered so.
watch(
    measuring,
    on => {
        if (!on) return
        const { width, height } = modal.value!.windowEl!.getBoundingClientRect()
        ownSize.value = { width, height }
        measuring.value = false
    },
    { flush: 'post' }
)

function previous() {
    if (props.hasPrevious) emit('previous')
}

function next() {
    if (props.hasNext) emit('next')
}

const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') previous()
    else if (e.key === 'ArrowRight') next()
}

let touchStartX = 0
let touchStartY = 0
let touchStartTarget: Element | null = null
let multiTouch = false

function onTouchStart(e: TouchEvent) {
    // A second finger turns the gesture into a pinch/zoom: hand it entirely to the
    // browser and stop tracking, so the following touchend neither navigates nor closes.
    if (e.touches.length > 1) {
        multiTouch = true
        return
    }
    touchStartX = e.touches[0].clientX
    touchStartY = e.touches[0].clientY
    touchStartTarget = e.target as Element
}

function onTouchEnd(e: TouchEvent) {
    if (multiTouch) {
        // Ignore every touchend of a pinch/zoom until its last finger lifts.
        if (e.touches.length === 0) multiTouch = false
        return
    }
    const dx = e.changedTouches[0].clientX - touchStartX
    const dy = e.changedTouches[0].clientY - touchStartY
    const isSwipe = Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)
    if (isSwipe) {
        if (dx < 0) {
            if (props.hasNext) emit('next')
            else emit('cancel')
        } else {
            if (props.hasPrevious) emit('previous')
            else emit('cancel')
        }
    } else if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) {
        // A tap on the media (a video's controls among it), a nav button, the
        // aside or the header keeps the lightbox open.
        if (!touchStartTarget!.closest('img, video, .Lightbox__nav, .Lightbox__aside, .Modal__header')) {
            emit('cancel')
        }
    }
}

const modal = ref<InstanceType<typeof Modal> | null>(null)
onMounted(() => {
    document.addEventListener('keyup', onKeyUp)
    window.addEventListener('resize', onResize)
    // Touch listeners go on the modal's root element (its own exposure point);
    // they are disposed of together with that element.
    const el = modal.value!.rootEl!
    el.addEventListener('touchstart', onTouchStart)
    el.addEventListener('touchend', onTouchEnd)
})
onUnmounted(() => {
    document.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('resize', onResize)
})
</script>
<template>
    <Modal ref="modal" class="Lightbox" :class="[media && (ownSized ? 'Lightbox--own-size' : 'Modal--expanded'), { 'Lightbox--media': media, 'Lightbox--aside': !!$slots.default }]" :style="navStyle" :title="title" :closable="!title" :buttons="false" :main-class="{ spinner: loading }" @cancel="emit('cancel')">
        <div v-if="media" class="Lightbox__stage" @contextmenu="emit('contextmenu', $event)">
            <video v-if="media.video" ref="mediaEl" :key="entry" :src="media.url" :aria-label="media.alt" controls autoplay @loadedmetadata="onLoaded" />
            <img v-else ref="mediaEl" :key="entry" :src="media.url" :alt="media.alt" @load="onLoaded" @click="emit('cancel')" />
            <p v-if="media.caption" class="Lightbox__caption">{{ media.caption }}</p>
        </div>
        <div v-if="$slots.default" class="Lightbox__aside" @contextmenu="emit('contextmenu', $event)">
            <slot />
        </div>
        <button v-if="hasPrevious" type="button" class="Lightbox__nav Lightbox__nav--previous" :aria-label="messages.previous" @click="previous" />
        <button v-if="hasNext" type="button" class="Lightbox__nav Lightbox__nav--next" :aria-label="messages.next" @click="next" />
    </Modal>
</template>
<style lang="scss">
@use '@greendrake/scss-kit' as *;

// The aside's width beside the media, and the least height of the two.
$aside-width: 20rem;
$aside-min-height: 20rem;
// A nav button's size, and its distance from the browser window's edge, as
// the script sets them.
$nav-size: var(--lightbox-nav-size);
$nav-inset: var(--lightbox-nav-inset);
// How far from the browser window's edge the nav buttons reach, with a gap.
$edge-clearance: calc(#{$nav-size} + 2 * #{$nav-inset});

.Lightbox {
    .Modal__toolbar .Modal__toolbar-btn {
        width: 18px;
        height: 18px;
        opacity: 0.8;
        &:hover {
            opacity: 1;
        }
    }
    // The media edge to edge, the window its frame, the aside beside it:
    // specific enough to override Modal's padding.
    &--media.Modal .Modal__main {
        padding: 0;
        overflow: auto;
        display: flex;
        align-items: stretch;
    }
    &__stage {
        flex: 1 1 auto;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        img,
        video {
            display: block;
            // min-height: 0 lets the media shrink within the column so an
            // optional caption below it always stays visible.
            min-height: 0;
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
        }
    }
    // As tall as the media's area, scrolling what it does not fit: sized as if
    // empty, its content takes no part in the window's height, which the
    // media alone sets. Its width is stated rather than left to a flex basis:
    // an engine sizing the window by its content from its items' own widths,
    // not their flex bases, counts one sized as if empty as its padding alone,
    // and squeezes the media under it. Long unbroken values wrap rather than widen
    // it.
    &--media &__aside {
        flex: none;
        width: $aside-width;
        contain: size;
        overflow: auto;
        overflow-wrap: anywhere;
        padding: var(--space-4);
    }
    // A window filling the browser window reaches its edges, where the nav
    // buttons lie over the aside; without a title to sit beside, the toolbar's
    // close button lies over its top corner. Its padding clears them, as far
    // from the window's edge as the nav buttons reach — less, without media,
    // the window's own padding it sits within.
    &--media.Modal--expanded &__aside,
    &--media:has(.Modal__toolbar) &__aside {
        padding-right: $edge-clearance;
    }
    &:not(.Lightbox--media):has(.Modal__toolbar) &__aside {
        padding-right: calc(#{$edge-clearance} - var(--space-4));
    }
    // Narrow, the aside goes under the media at its own height, and the
    // window scrolls them both.
    @include respond-below('narrow') {
        &--media.Lightbox--aside .Modal__main {
            flex-direction: column;
        }
        &--aside &__stage,
        &--media &__aside {
            flex: none;
        }
        &--media &__aside {
            width: auto;
            contain: none;
        }
    }
    // The window around the media at its own size, centred however narrow the
    // browser window, whose bottom sheet would otherwise stretch it: specific
    // enough to override Modal's own rules.
    &.Lightbox--own-size.Modal {
        align-items: center;
        .Modal__window {
            width: auto;
            max-width: none;
            border-radius: var(--modal-border-radius);
            padding-bottom: 0;
        }
        // The media alone fits whole: the bottom sheet's bound and scroll go.
        // An aside, under the media on a narrow screen, keeps them for what it
        // grows by once the window is measured.
        &:not(.Lightbox--aside) .Modal__window {
            max-height: none;
            overflow: visible;
        }
        .Modal__main {
            overflow: visible;
            img,
            video {
                max-width: none;
                max-height: none;
            }
        }
        // Room for the aside beside small media, which the window measured
        // so takes in: a window filling the browser window has its own height.
        &.Lightbox--aside .Modal__main {
            min-height: $aside-min-height;
        }
    }
    &__caption {
        flex: 0 0 auto;
        // Takes the media's width, adding none to the window's: a long one
        // wraps rather than widens it.
        width: 0;
        min-width: 100%;
        margin: 0;
        padding: var(--space-2) var(--space-3);
        text-align: center;
        // URLs and other unbroken strings must wrap rather than overflow.
        word-break: break-word;
        opacity: 0.85;
    }
    // At the browser window's edges, whatever the window's size: they stay put
    // while the items stepped through size it differently, and leave a small
    // window's content uncovered.
    &__nav {
        @include icon;
        position: fixed;
        top: 50%;
        transform: translateY(-50%);
        width: $nav-size;
        height: $nav-size;
        cursor: default;
        padding: 0;
        background-color: var(--font-color);
        border-radius: 50%;
        opacity: 0.8;
        &:hover {
            opacity: 1;
        }
        &--previous {
            left: $nav-inset;
            @include i('chevron-left');
        }
        &--next {
            right: $nav-inset;
            @include i('chevron-right');
        }
    }
}
</style>
