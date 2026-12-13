<script setup lang="ts">
import { computed, inject } from 'vue';
import type { ContentResult } from '../../shared/types';
import { cardEffect } from '../card-summary';
import { townView } from '../town/preference';
import ContentCard from './ContentCard.vue';

const props = defineProps<{ content?: ContentResult | null; prompt?: string }>();
const town = inject(townView, undefined);
const effect = computed(() => props.content ? cardEffect(props.content) : '');
</script>

<template>
  <!-- 进入操作步骤后保留原图和完整效果，选项紧跟其后。服务器另发的提示仍需显示。 -->
  <div v-if="town && content" class="choice-card-info">
    <ContentCard :content="content" compact preview />
    <div>
      <p v-if="effect">{{ effect }}</p>
      <details v-if="(content.description && content.description !== effect) || content.quote" :key="content.id" class="card-story">
        <summary>卡牌故事</summary>
        <p v-if="content.description && content.description !== effect">{{ content.description }}</p>
        <blockquote v-if="content.quote">“{{ content.quote }}”</blockquote>
      </details>
    </div>
  </div>
  <ContentCard v-else-if="content" :content="content" />
  <p v-if="prompt && (!town || prompt !== effect)" class="notice">{{ prompt }}</p>
</template>
