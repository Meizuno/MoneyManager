<script setup lang="ts">
import type { Debt } from "#shared/schemas/debt";
import { DEFAULT_CURRENCY } from "~/utils/money";

// Debts: money lent (owed to me) and borrowed (I owe), apart from the
// budget. What is open now, totalled per currency each way; then the open
// debts, and the settled ones folded away below.
definePageMeta({ alias: "/demo/debts" });
const { t } = useI18n();
const { readOnly } = useDemo();
useHead({ title: t("debts.pageTitle") });
const { listDebts } = useDebts();

const { data: debts } = await useAsyncData("debts", () => listDebts(), { default: () => [] as Debt[] });

const openDebts = computed(() => debts.value.filter(d => !d.settled));
const settledDebts = computed(() => debts.value.filter(d => d.settled));
const showSettled = ref(false);

// { lent: [[CZK, 12000], [EUR, 50]], borrowed: [...] }
const totals = computed(() => {
  const sum = { lent: new Map<string, number>(), borrowed: new Map<string, number>() };
  for (const debt of openDebts.value) {
    const code = (debt.currency || DEFAULT_CURRENCY).toUpperCase();
    const map = sum[debt.direction];
    map.set(code, Math.round(((map.get(code) ?? 0) + debt.balance) * 100) / 100);
  }
  return { lent: [...sum.lent], borrowed: [...sum.borrowed] };
});

// The form: new when `editing` is null.
const formOpen = ref(false);
const editing = ref<Debt | null>(null);
const opening = ref(0);
function openForm(debt: Debt | null = null) {
  editing.value = debt;
  opening.value++;
  formOpen.value = true;
}

const phone = ref(false);
onMounted(() => {
  const query = window.matchMedia("(max-width: 639px)");
  phone.value = query.matches;
  query.addEventListener("change", (event) => {
    phone.value = event.matches;
  });
});
const formTitle = computed(() => t(editing.value ? "debts.editTitle" : "debts.newTitle"));
</script>

<template>
  <div class="flex flex-col gap-4 sm:gap-5">
    <div class="flex items-center justify-between gap-3">
      <h1 class="font-display text-xl font-semibold tracking-tight text-highlighted sm:text-2xl">
        {{ $t('debts.title') }}
      </h1>
      <UButton v-if="!readOnly" icon="i-heroicons-plus" @click="openForm()">
        {{ $t('debts.add') }}
      </UButton>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div v-for="side in (['lent', 'borrowed'] as const)" :key="side" class="panel p-4">
        <p class="text-xs font-medium text-muted">
          {{ $t(`debts.totals.${side}`) }}
        </p>
        <p v-if="!totals[side].length" class="mt-1 text-lg font-semibold text-muted tabular-nums">
          —
        </p>
        <MoneyAmount
          v-for="[code, amount] in totals[side]"
          :key="code"
          :amount="amount"
          :currency="code"
          class="mt-1 block text-lg font-semibold sm:text-xl"
          :class="side === 'lent' ? 'text-emerald-600 dark:text-emerald-400' : 'text-highlighted'"
        />
      </div>
    </div>

    <UEmpty
      v-if="!debts.length"
      icon="i-heroicons-scale"
      :title="$t('debts.empty.title')"
      :description="$t('debts.empty.description')"
      class="panel"
    />

    <div v-if="openDebts.length" class="flex flex-col gap-2">
      <DebtCard v-for="debt in openDebts" :key="debt.id" :debt="debt" :read-only="readOnly" @edit="openForm" />
    </div>

    <div v-if="settledDebts.length" class="flex flex-col gap-2">
      <UButton
        color="neutral"
        variant="link"
        class="self-start px-1"
        :trailing-icon="showSettled ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'"
        @click="showSettled = !showSettled"
      >
        {{ $t('debts.settledCount', { count: settledDebts.length }) }}
      </UButton>
      <template v-if="showSettled">
        <DebtCard v-for="debt in settledDebts" :key="debt.id" :debt="debt" :read-only="readOnly" @edit="openForm" />
      </template>
    </div>

    <UDrawer v-if="phone" v-model:open="formOpen" :title="formTitle" :ui="{ body: 'pb-6' }">
      <template #body>
        <DebtForm :key="opening" :debt="editing" @done="formOpen = false" />
      </template>
    </UDrawer>
    <UModal v-else v-model:open="formOpen" :title="formTitle" :ui="{ content: 'sm:max-w-md' }">
      <template #body>
        <DebtForm :key="opening" :debt="editing" @done="formOpen = false" />
      </template>
    </UModal>
  </div>
</template>
