<script setup lang="ts">
// A Lightbox stepping through the items it is given, from the one at
// startIndex.
import { ref } from 'vue'
import Lightbox from './Lightbox.vue'
import type { GalleryItem } from './media'

const props = withDefaults(
    defineProps<{
        items: GalleryItem[]
        startIndex?: number
    }>(),
    { startIndex: 0 }
)

defineEmits<{
    cancel: []
}>()

const index = ref(props.startIndex)
</script>
<template>
    <Lightbox class="Gallery" :media="items[index]" :has-previous="index > 0" :has-next="index < items.length - 1" @previous="index--" @next="index++" @cancel="$emit('cancel')" />
</template>
