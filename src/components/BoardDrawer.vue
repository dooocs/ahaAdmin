<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
export interface BoardDetail {
  title: string
  fields: { label: string; value: string }[]
  note: string
}
defineProps<{ item: BoardDetail }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog ref="dialog" class="board-drawer" aria-labelledby="drawer-title" @cancel="emit('close')" @click="($event.target === dialog) && emit('close')">
    <article class="drawer-paper">
      <header><button type="button" autofocus aria-label="关闭详情" @click="emit('close')">×</button><span>详情</span></header>
      <div class="drawer-body">
        <h2 id="drawer-title">{{ item.title }}</h2>
        <dl><template v-for="field in item.fields" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></template></dl>
        <p v-if="item.note">{{ item.note }}</p>
      </div>
    </article>
  </dialog>
</template>
