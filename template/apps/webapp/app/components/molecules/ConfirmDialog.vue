<script setup lang="ts">
import { useId } from 'vue';

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  confirmLabel: undefined,
  confirmVariant: 'primary',
  loading: false,
});

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

const { t } = useI18n();

// Unique per instance, so two dialogs on one page never name each other.
const titleId = useId();
const messageId = useId();

const resolvedConfirmLabel = computed(
  () => props.confirmLabel ?? t('common.actions.confirm'),
);
</script>

<template>
  <AppOverlay
    :open="open"
    role="alertdialog"
    :labelled-by="titleId"
    :described-by="messageId"
    @close="emit('cancel')"
  >
    <AppCard variant="elevated" class="w-full max-w-md shadow-xl">
      <AppHeading :id="titleId" as="h3" size="sm">{{ title }}</AppHeading>
      <AppText :id="messageId" color="secondary" class="mt-2">{{ message }}</AppText>
      <AppStack direction="row" justify="end" gap="md" class="mt-6">
        <AppButton
          variant="secondary"
          size="sm"
          :disabled="loading"
          @click="emit('cancel')"
        >
          {{ t('common.actions.cancel') }}
        </AppButton>
        <AppButton
          :variant="confirmVariant"
          size="sm"
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ resolvedConfirmLabel }}
        </AppButton>
      </AppStack>
    </AppCard>
  </AppOverlay>
</template>
