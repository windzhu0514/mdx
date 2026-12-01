<script setup lang="ts">
import { computed } from "vue";
import { t } from "../i18n";
import { lineDifference } from "../utils/reviewText";

const props = defineProps<{
    title: string;
    heading: string;
    before: string;
    after: string;
    blocked: string;
}>();
const emit = defineEmits<{ accept: []; reject: [] }>();

const differences = computed(() =>
    lineDifference(props.before, props.after).filter(
        ({ kind, text }) => kind !== "same" && (text || (props.before && props.after)),
    ),
);
</script>

<template>
    <details class="agent-section-review">
        <summary>
            <strong>{{ t("审阅 Agent 修改", "Review Agent edit") }}</strong>
            <span> · {{ title }}</span>
            <span v-if="heading"> · {{ heading }}</span>
        </summary>
        <div class="agent-review-body">
            <pre
                :aria-label="t('修改差异', 'Edit diff')"
            ><span v-for="(line, index) in differences" :key="index" :class="line.kind">{{ line.kind === 'removed' ? '− ' : '+ ' }}{{ line.text }}{{ '\n' }}</span></pre>
            <p v-if="blocked" role="status">{{ blocked }}</p>
            <div class="agent-review-actions">
                <button type="button" @click="emit('reject')">
                    {{ t("拒绝修改", "Reject edit") }}
                </button>
                <button
                    type="button"
                    :disabled="Boolean(blocked)"
                    @click="emit('accept')"
                >
                    {{ t("接受修改", "Accept edit") }}
                </button>
            </div>
        </div>
    </details>
</template>

<style scoped>
.agent-section-review {
    flex: 0 0 auto;
    min-width: 0;
    padding: 7px 12px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
    font-size: 0.875rem;
}

summary {
    cursor: pointer;
    overflow-wrap: anywhere;
}

.agent-review-body pre {
    max-height: min(25vh, 200px);
    margin: 8px 0;
    padding: 8px;
    overflow: auto;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.added {
    color: var(--color-success);
}

.removed {
    color: var(--color-danger);
}

.agent-review-body p {
    margin: 6px 0;
    color: var(--color-danger);
}

.agent-review-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
}

button {
    padding: 4px 9px;
    color: inherit;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-bg-elevated);
}

button:hover:not(:disabled) {
    border-color: var(--color-primary);
    cursor: pointer;
}

button:disabled {
    opacity: 0.55;
}
</style>
