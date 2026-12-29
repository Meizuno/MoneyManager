<script setup lang="ts">
import type { Debt } from "#shared/schemas/debt";

// One debt: folded to who, which way and how much is owed now; open to a
// change of the amount (more, back, or the new total), its history, and
// editing or deleting it.
const props = defineProps<{ debt: Debt, readOnly?: boolean }>();
const emit = defineEmits<{ edit: [debt: Debt] }>();
const { t } = useI18n();
const { addEntry, deleteEntry, deleteDebt } = useDebts();

const open = ref(false);

type Mode = "more" | "back" | "total";
const change = reactive({ mode: "back" as Mode, amount: "", date: localDay(), note: "" });
const modeTabs = computed(() => [
  { label: t(`debts.change.more.${props.debt.direction}`), value: "more" },
  { label: t(`debts.change.back.${props.debt.direction}`), value: "back" },
  { label: t("debts.change.total"), value: "total" },
]);

const typed = computed(() => parseAmount(change.amount));
// The signed entry the form would write.
const delta = computed(() => {
  const n = typed.value;
  if (n === null || n < 0) return null;
  if (change.mode === "more") return n;
  if (change.mode === "back") return -n;
  return Math.round((n - props.debt.balance) * 100) / 100;
});
const canSave = computed(() => delta.value !== null && delta.value !== 0 && (change.mode === "total" || typed.value! > 0) && !!change.date);
const saving = ref(false);

async function saveChange() {
  if (!canSave.value || saving.value) return;
  saving.value = true;
  const ok = await addEntry(props.debt.id, { amount: delta.value!, date: change.date, note: change.note });
  saving.value = false;
  if (ok) Object.assign(change, { amount: "", note: "", date: localDay() });
}

// Delete asks twice, as the transaction form does: the first click arms it.
const armed = ref<string | null>(null);
let disarm: ReturnType<typeof setTimeout> | undefined;
function confirmThen(key: string, action: () => void) {
  if (armed.value !== key) {
    armed.value = key;
    clearTimeout(disarm);
    disarm = setTimeout(() => (armed.value = null), 3000);
    return;
  }
  armed.value = null;
  action();
}
onBeforeUnmount(() => clearTimeout(disarm));

const owedToMe = computed(() => props.debt.direction === "lent");
</script>

<template>
  <UCollapsible v-model:open="open" class="panel" :ui="{ content: 'motion-reduce:animate-none' }">
    <button type="button" class="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left" :class="{ 'opacity-60': debt.settled && !open }">
      <span
        class="grid size-9 shrink-0 place-items-center rounded-full"
        :class="owedToMe ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'"
      >
        <UIcon :name="debt.settled ? 'i-heroicons-check' : owedToMe ? 'i-heroicons-arrow-up-right' : 'i-heroicons-arrow-down-left'" class="size-4" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-semibold text-highlighted">{{ debt.name }}</span>
        <span class="block truncate text-xs text-muted">
          {{ debt.settled ? $t('debts.settled') : $t(`debts.direction.${debt.direction}Short`) }} · {{ shortDay(debt.updated) }}
        </span>
      </span>
      <MoneyAmount
        :amount="debt.balance"
        :currency="debt.currency"
        class="shrink-0 text-sm font-semibold"
        :class="debt.settled ? 'text-muted' : owedToMe ? 'text-emerald-600 dark:text-emerald-400' : 'text-highlighted'"
      />
      <UIcon name="i-heroicons-chevron-down" class="size-4 shrink-0 text-muted transition-transform" :class="open ? 'rotate-180' : ''" />
    </button>

    <template #content>
      <div class="flex flex-col gap-4 border-t border-default px-4 py-4">
        <form v-if="!readOnly" class="flex flex-col gap-3" @submit.prevent="saveChange">
          <UTabs v-model="change.mode" :items="modeTabs" :content="false" size="sm" class="w-full" />
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_10rem]">
            <UInput
              v-model="change.amount"
              inputmode="decimal"
              :placeholder="change.mode === 'total' ? formatNumber(debt.balance) : '0.00'"
              :aria-label="$t(change.mode === 'total' ? 'debts.change.newTotal' : 'debts.form.amount')"
              class="w-full"
            />
            <UInput v-model="change.date" type="date" :aria-label="$t('debts.form.date')" class="w-full" />
          </div>
          <div class="flex gap-2">
            <UInput v-model="change.note" :placeholder="$t('debts.change.notePlaceholder')" :aria-label="$t('debts.form.note')" class="min-w-0 flex-1" />
            <UButton type="submit" :loading="saving" :disabled="!canSave">
              {{ $t('debts.change.save') }}
            </UButton>
          </div>
          <p v-if="change.mode === 'total' && delta" class="text-xs text-muted">
            {{ $t('debts.change.willRecord') }} <MoneyAmount :amount="delta" :currency="debt.currency" signed />
          </p>
        </form>

        <div>
          <h3 class="mb-1 text-xs font-medium tracking-wide text-muted uppercase">
            {{ $t('debts.history') }}
          </h3>
          <ul class="divide-y divide-default">
            <li v-for="entry in debt.entries" :key="entry.id" class="group flex items-center gap-3 py-2">
              <span class="min-w-0 flex-1">
                <span v-if="entry.note" class="block text-sm break-words">{{ entry.note }}</span>
                <span class="block text-xs text-muted tabular-nums">{{ shortDay(entry.date) }}</span>
              </span>
              <MoneyAmount
                :amount="entry.amount"
                :currency="debt.currency"
                signed
                class="shrink-0 text-sm font-medium"
                :class="entry.amount < 0 ? 'text-muted' : 'text-highlighted'"
              />
              <UButton
                v-if="!readOnly && debt.entries.length > 1"
                size="xs"
                :color="armed === `e${entry.id}` ? 'error' : 'neutral'"
                :variant="armed === `e${entry.id}` ? 'soft' : 'ghost'"
                :icon="armed === `e${entry.id}` ? 'i-heroicons-exclamation-triangle' : 'i-heroicons-trash'"
                :aria-label="$t('debts.deleteEntry')"
                @click="confirmThen(`e${entry.id}`, () => deleteEntry(debt.id, entry.id))"
              />
            </li>
          </ul>
        </div>

        <div v-if="!readOnly" class="flex justify-between gap-2">
          <UButton color="neutral" variant="outline" size="sm" icon="i-heroicons-pencil-square" @click="emit('edit', debt)">
            {{ $t('debts.edit') }}
          </UButton>
          <UButton
            size="sm"
            :color="armed === 'debt' ? 'error' : 'neutral'"
            :variant="armed === 'debt' ? 'soft' : 'ghost'"
            :icon="armed === 'debt' ? 'i-heroicons-exclamation-triangle' : 'i-heroicons-trash'"
            @click="confirmThen('debt', () => deleteDebt(debt.id))"
          >
            {{ armed === 'debt' ? $t('form.confirmDelete') : $t('common.delete') }}
          </UButton>
        </div>
      </div>
    </template>
  </UCollapsible>
</template>
