<script setup lang="ts">
import type { Debt, DebtDirection } from "#shared/schemas/debt";
import { DEFAULT_CURRENCY } from "~/utils/money";

// A new debt — which way, with whom, how much, when — or, given `debt`,
// its name, direction and currency. The amount of an existing debt moves
// by entries (DebtCard), so it is not here.
const props = defineProps<{ debt?: Debt | null }>();
const emit = defineEmits<{ done: [] }>();
const { t } = useI18n();
const { createDebt, updateDebt } = useDebts();

const editing = computed(() => !!props.debt);
const form = reactive({
  direction: (props.debt?.direction ?? "lent") as DebtDirection,
  name: props.debt?.name ?? "",
  amount: "",
  currency: props.debt?.currency ?? "",
  date: localDay(),
  note: "",
});

const directionTabs = computed(() => [
  { label: t("debts.direction.lent"), value: "lent" },
  { label: t("debts.direction.borrowed"), value: "borrowed" },
]);

const amount = computed(() => parseAmount(form.amount));
const valid = computed(() => form.name.trim() !== "" && (editing.value || (amount.value !== null && amount.value > 0 && !!form.date)));
const saving = ref(false);

async function save() {
  if (!valid.value || saving.value) return;
  saving.value = true;
  const ok = editing.value
    ? await updateDebt(props.debt!.id, { name: form.name, direction: form.direction, currency: form.currency })
    : await createDebt({ direction: form.direction, name: form.name, amount: amount.value!, currency: form.currency, date: form.date, note: form.note });
  saving.value = false;
  if (ok) emit("done");
}
</script>

<template>
  <form class="flex flex-col gap-4" @submit.prevent="save">
    <UTabs v-model="form.direction" :items="directionTabs" :content="false" class="w-full" />
    <p class="-mt-2 text-xs text-muted">
      {{ $t(`debts.direction.${form.direction}Hint`) }}
    </p>

    <UFormField :label="$t('debts.form.name')">
      <UInput v-model="form.name" :placeholder="$t('debts.form.namePlaceholder')" size="lg" class="w-full" autofocus />
    </UFormField>

    <div v-if="!editing" class="grid grid-cols-[1fr_6rem] gap-3">
      <UFormField :label="$t('debts.form.amount')">
        <UInput v-model="form.amount" inputmode="decimal" placeholder="0.00" size="lg" class="w-full" />
      </UFormField>
      <UFormField :label="$t('debts.form.currency')">
        <UInput v-model="form.currency" :placeholder="DEFAULT_CURRENCY" maxlength="3" size="lg" class="w-full uppercase" />
      </UFormField>
    </div>
    <UFormField v-else :label="$t('debts.form.currency')">
      <UInput v-model="form.currency" :placeholder="DEFAULT_CURRENCY" maxlength="3" size="lg" class="w-24 uppercase" />
    </UFormField>

    <div v-if="!editing" class="grid grid-cols-[10rem_1fr] gap-3">
      <UFormField :label="$t('debts.form.date')">
        <UInput v-model="form.date" type="date" size="lg" class="w-full" />
      </UFormField>
      <UFormField :label="$t('debts.form.note')" :hint="$t('form.optional')">
        <UInput v-model="form.note" size="lg" class="w-full" />
      </UFormField>
    </div>

    <UButton type="submit" size="lg" block :loading="saving" :disabled="!valid">
      {{ editing ? $t('form.saveChanges') : $t('debts.add') }}
    </UButton>
  </form>
</template>
