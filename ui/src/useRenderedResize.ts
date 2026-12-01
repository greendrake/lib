import { onMounted, onUnmounted, type Ref } from 'vue'

// Calls onResize whenever the target's size changes while it is rendered,
// from the component's mount to its unmount. A target that is not rendered —
// under `display: none`, or out of the document while KeepAlive holds its
// component aside — has no size to read, so its going so is no resize:
// onResize is not called for it.
export default function useRenderedResize(target: Readonly<Ref<Element | null>>, onResize: () => void): void {
    const observer = new ResizeObserver(() => {
        if (target.value!.getClientRects().length > 0) onResize()
    })
    onMounted(() => observer.observe(target.value!))
    onUnmounted(() => observer.disconnect())
}
