<script setup lang="ts">
import type { Ref } from "vue";
import { moveArrayElement, useSortable } from "@vueuse/integrations/useSortable";
import type { TransactionSummary } from "#shared/schemas/transaction";
import { allocation, otherPercent, plannedAmounts, sharePercent, type PlanMode } from "#shared/utils/plan";
import type { IncomeCategory, SplitRule } from "~/composables/useCategories";
import { DEFAULT_CURRENCY } from "~/utils/money";
import { currentMonth, periodLabel, periodRange } from "~/utils/period";

// The budget plan: what every expense category gets each month — all of
// them a share of the income, or all an exact amount (shared/utils/plan.ts),
// "Other" taking the rest — which the overview measures spending against,
// and the categories income is filed under. Edits save as you type; the grip
// reorders.
definePageMeta({ alias: "/demo/categories" });
const { t } = useI18n();
const notice = useNotice();
const { readOnly } = useDemo();
const { apiFetch } = useAuth();
useHead({ title: t("plan.pageTitle") });

const {
  splitRules: rules,
  incomeCategories: categories,
  planMode,
  setPlanMode,
  savingRule,
  savingCategory,
  ensureSplitRules,
  ensureIncomeCategories,
  addRule,
  updateRule,
  removeRule,
  reorderRules,
  addCategory,
  updateCategory,
  removeCategory,
  reorderCategories,
  setDefault,
} = useCategories();

// This month's income turns the shares into amounts, and the amounts into
// shares.
const month = currentMonth();
const { data: summary } = await useAsyncData(
  "plan-income",
  () => apiFetch<TransactionSummary>("/api/transactions/summary", { query: periodRange(month) }),
);
await Promise.all([ensureSplitRules(), ensureIncomeCategories()]);

const income = computed(() => summary.value?.income ?? 0);
const byAmount = computed(() => planMode.value === "amount");
const plan = computed(() => allocation(rules.value, income.value, planMode.value));
const planned = computed(() => plannedAmounts(rules.value, income.value, planMode.value));
const plannedOf = (rule: SplitRule) => planned.value[rules.value.indexOf(rule)] ?? 0;
// "Other" is last and stays out of the sortable list: its place and its
// plan are not the user's to set.
const regular = computed(() => rules.value.filter(r => !r.is_other));
const other = computed(() => rules.value.find(r => r.is_other) ?? null);
const restPercent = computed(() => otherPercent(rules.value));
// How much of the income the plan speaks for: by shares the categories'
// percents (Other makes it 100 unless they are over); by amounts what they
// come to of this month's income, when there is one.
const allocatedPercent = computed(() => (byAmount.value ? plan.value.percent : Math.max(100, sharePercent(rules.value))));
const overLimit = computed(() => (byAmount.value ? income.value > 0 && plan.value.unallocated < 0 : sharePercent(rules.value) > 100));
// How wide a category is in the bar: its share of the income.
const widthOf = (rule: SplitRule) =>
  income.value > 0 ? (plannedOf(rule) / income.value) * 100 : byAmount.value ? 0 : rule.is_other ? restPercent.value : Number(rule.percent);

// Every category planned the same way. Going to amounts, each one without
// an amount starts at what its share comes to this month; the shares stay,
// so coming back finds them.
const switching = ref(false);
async function planBy(mode: PlanMode) {
  if (mode === planMode.value || switching.value) return;
  switching.value = true;
  try {
    await setPlanMode(mode, income.value);
  }
  catch (error) {
    failed("plan.toast.saveError", error);
  }
  finally {
    switching.value = false;
  }
}

// Label and percent edits go to the server after a short pause; the
// v-model has already updated the shared cache.
const timers = new Map<string, ReturnType<typeof setTimeout>>();
function later(key: string, save: () => Promise<unknown>) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => void save().catch(() => failed("plan.toast.saveError")), 600));
}
const onRuleInput = (rule: SplitRule) => later(`rule:${rule.id}`, () => updateRule(rule));
const onCategoryInput = (category: IncomeCategory) => later(`category:${category.id}`, () => updateCategory(category));

function failed(title: string, error?: unknown) {
  const message = (error as { data?: { message?: string } } | undefined)?.data?.message;
  notice.failed(t(title), message);
}

// A category still used by transactions can't go; the server says so.
async function remove(kind: "rule" | "category", id: number) {
  try {
    await (kind === "rule" ? removeRule(id) : removeCategory(id));
  }
  catch (error) {
    failed("plan.toast.deleteError", error);
  }
}

async function toggleDefault(type: "income" | "expense", category: { id: number, is_default: boolean }) {
  try {
    await setDefault(type, category.id, !category.is_default);
  }
  catch (error) {
    failed("plan.toast.defaultError", error);
  }
}
async function add(kind: "rule" | "category") {
  try {
    await (kind === "rule" ? addRule() : addCategory());
  }
  catch (error) {
    failed("plan.toast.addError", error);
  }
}

// Drag to reorder (SortableJS): only the grip drags, so the inputs stay
// selectable. A drop moves the category in the shared list — which every
// other place reads, so they all take the new order at once — and saves it.
//
// The move is made here, by hand: an onUpdate given to useSortable takes
// the place of its own, which is the one that moves the array. Without it
// SortableJS moved the row on screen, the list behind it stayed as it was,
// and the old order was what got saved — so a reload put everything back.
async function dropped(list: Ref<{ id: number }[]>, save: (ids: number[]) => Promise<unknown>, e: { oldIndex?: number, newIndex?: number }) {
  if (e.oldIndex === undefined || e.newIndex === undefined || e.oldIndex === e.newIndex) return;
  moveArrayElement(list, e.oldIndex, e.newIndex, e as Parameters<typeof moveArrayElement>[3]);
  // moveArrayElement puts the item back in on the next tick.
  await nextTick();
  try {
    await save(list.value.map(c => c.id));
  }
  catch (error) {
    failed("plan.toast.reorderError", error);
  }
}
const rulesEl = ref<HTMLElement | null>(null);
useSortable(rulesEl, rules, {
  handle: ".drag-handle",
  disabled: readOnly.value,
  animation: 150,
  onUpdate: (e: { oldIndex?: number, newIndex?: number }) => void dropped(rules, reorderRules, e),
});
const categoriesEl = ref<HTMLElement | null>(null);
useSortable(categoriesEl, categories, {
  handle: ".drag-handle",
  disabled: readOnly.value,
  animation: 150,
  onUpdate: (e: { oldIndex?: number, newIndex?: number }) => void dropped(categories, reorderCategories, e),
});
</script>

<template>
  <!-- The read-only demo: every field and button here is disabled at once. -->
  <fieldset :disabled="readOnly" class="flex min-w-0 flex-col gap-4 sm:gap-6">
    <div>
      <h1 class="font-display text-2xl font-semibold tracking-tight text-highlighted">{{ $t('plan.title') }}</h1>
      <p class="mt-1 max-w-2xl text-sm text-muted">{{ $t('plan.description') }}</p>
      <p class="mt-1 max-w-2xl text-xs text-dimmed">{{ $t('plan.defaultHint') }}</p>
    </div>

    <!-- How the income is split -->
    <section class="panel p-5 sm:p-6">
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p class="text-sm font-medium text-muted">{{ $t(byAmount ? 'plan.allocatedAmounts' : 'plan.allocated') }}</p>
          <p class="font-display text-3xl font-semibold" :class="overLimit ? 'text-rose-600 dark:text-rose-400' : 'text-highlighted'">
            <!-- By amounts, what they add up to; by shares, the percent. -->
            <template v-if="byAmount">{{ formatMoney(plan.planned, null, false) }}</template>
            <template v-else>{{ allocatedPercent }}%</template>
            <span v-if="byAmount && income > 0 && plan.unallocated > 0" class="text-base font-medium text-muted">
              · {{ $t('plan.unallocatedAmount', { amount: formatMoney(plan.unallocated, null, false) }) }}
            </span>
          </p>
          <p class="mt-1 text-sm text-muted">
            {{ income > 0
              ? $t('plan.basedOn', { month: periodLabel(month).split(' ')[0], amount: formatMoney(income, null, false) })
              : $t('plan.noIncomeYet') }}
          </p>
        </div>
        <!-- How every category is planned: one way for all of them. -->
        <div class="flex flex-col items-start gap-1 sm:items-end">
          <p class="text-xs font-medium text-muted">{{ $t('plan.planAs') }}</p>
          <div class="flex overflow-hidden rounded-lg border border-default text-sm font-medium" role="group" :aria-label="$t('plan.planAs')">
            <button
              type="button"
              class="px-3 py-1.5 transition-colors disabled:opacity-60"
              :class="byAmount ? 'text-muted hover:text-highlighted' : 'bg-elevated text-highlighted'"
              :aria-pressed="!byAmount"
              :disabled="switching"
              @click="planBy('percent')"
            >
              {{ $t('plan.byShares') }}
            </button>
            <button
              type="button"
              class="border-l border-default px-3 py-1.5 transition-colors disabled:opacity-60"
              :class="byAmount ? 'bg-elevated text-highlighted' : 'text-muted hover:text-highlighted'"
              :aria-pressed="byAmount"
              :disabled="switching"
              @click="planBy('amount')"
            >
              {{ $t('plan.byAmounts', { currency: DEFAULT_CURRENCY }) }}
            </button>
          </div>
        </div>
      </div>
      <div class="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-elevated">
        <div
          v-for="rule in rules"
          :key="rule.id"
          class="h-full transition-[width] duration-300 first:rounded-l-full"
          :style="{ width: `${Math.min(widthOf(rule), 100)}%`, backgroundColor: categoryHex(rule.color) }"
          :title="`${rule.label}: ${byAmount ? formatMoney(plannedOf(rule), null, false) : `${rule.is_other ? restPercent : rule.percent}%`}`"
        />
      </div>
      <UAlert
        v-if="overLimit"
        class="mt-4"
        color="error"
        variant="subtle"
        icon="i-heroicons-exclamation-triangle"
        :title="$t(byAmount ? 'plan.overIncomeTitle' : 'plan.overLimitTitle')"
        :description="byAmount
          ? $t('plan.overIncomeDesc', { amount: formatMoney(-plan.unallocated, null, false) })
          : $t('plan.overLimitDesc', { percent: Math.round((sharePercent(rules) - 100) * 10) / 10 })"
      />
    </section>

    <div class="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <!-- Expense categories: each one's share or amount -->
      <section class="panel p-5 sm:p-6">
        <header class="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-semibold text-highlighted">{{ $t('plan.expenseTitle') }}</h2>
            <p class="text-sm text-muted">{{ $t(byAmount ? 'plan.expenseDescAmounts' : 'plan.expenseDesc') }}</p>
          </div>
          <UButton icon="i-heroicons-plus" color="neutral" variant="outline" size="sm" :loading="savingRule" @click="add('rule')">
            {{ $t('common.add') }}
          </UButton>
        </header>

        <ul ref="rulesEl" class="-mx-2 flex flex-col">
          <li v-for="rule in regular" :key="rule.id" class="group flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-elevated/50">
            <span class="drag-handle cursor-grab text-dimmed active:cursor-grabbing" :title="$t('plan.drag')">
              <UIcon name="i-lucide-grip-vertical" class="size-4" />
            </span>
            <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: categoryHex(rule.color) }" />
            <input
              v-model="rule.label"
              type="text"
              class="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-medium text-highlighted outline-none focus:bg-elevated"
              :placeholder="$t('plan.expensePlaceholder')"
              :aria-label="$t('plan.name')"
              @input="onRuleInput(rule)"
            >
            <label v-if="!byAmount" class="flex items-center rounded-lg border border-default bg-default px-2 focus-within:border-primary">
              <input
                v-model.number="rule.percent"
                type="number"
                min="0"
                max="100"
                step="1"
                class="w-10 bg-transparent py-1 text-right text-sm tabular-nums text-highlighted outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                :aria-label="$t('plan.percent')"
                @input="onRuleInput(rule)"
              >
              <span class="text-xs text-muted">%</span>
            </label>
            <label v-else class="flex items-center gap-1 rounded-lg border border-default bg-default px-2 focus-within:border-primary">
              <input
                v-model.number="rule.amount"
                type="number"
                min="0"
                step="100"
                class="w-20 bg-transparent py-1 text-right text-sm tabular-nums text-highlighted outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                :aria-label="$t('plan.amount')"
                @input="onRuleInput(rule)"
              >
              <span class="text-xs text-muted">{{ DEFAULT_CURRENCY }}</span>
            </label>
            <!-- By shares, what the share comes to this month; by amounts the
                 amount says it all. -->
            <span v-if="!byAmount" class="hidden w-28 shrink-0 text-right text-sm tabular-nums text-muted sm:block">
              {{ income > 0 ? formatMoney(plannedOf(rule), null, false) : '—' }}
            </span>
            <!-- The default: where a new entry with no category goes when its
                 name has no history. Filled for the one that is; a tap on
                 it again leaves the list with none, and then Other. -->
            <UButton
              :icon="rule.is_default ? 'i-heroicons-star-solid' : 'i-heroicons-star'"
              color="neutral"
              variant="ghost"
              size="xs"
              :class="rule.is_default ? 'text-amber-500 hover:text-amber-600' : 'opacity-60 group-hover:opacity-100'"
              :aria-pressed="rule.is_default"
              :aria-label="$t(rule.is_default ? 'plan.default' : 'plan.makeDefault')"
              :title="$t(rule.is_default ? 'plan.default' : 'plan.makeDefault')"
              @click="toggleDefault('expense', rule)"
            />
            <UButton
              icon="i-heroicons-trash"
              color="neutral"
              variant="ghost"
              size="xs"
              class="opacity-60 group-hover:opacity-100 hover:text-error"
              :aria-label="$t('common.delete')"
              @click="remove('rule', rule.id)"
            />
          </li>
        </ul>
        <!-- Other: always last, never deleted; by shares it takes what the
             rest leave of 100%, by amounts it has an amount of its own or,
             left empty, what the rest leave of the income (shown grey). -->
        <div v-if="other" class="group -mx-2 flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-elevated/50">
          <span class="w-4 shrink-0" />
          <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: categoryHex(other.color) }" />
          <input
            v-model="other.label"
            type="text"
            class="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-medium text-highlighted outline-none focus:bg-elevated"
            :aria-label="$t('plan.name')"
            @input="onRuleInput(other)"
          >
          <label v-if="byAmount" class="flex items-center gap-1 rounded-lg border border-default bg-default px-2 focus-within:border-primary">
            <input
              v-model.number="other.amount"
              type="number"
              min="0"
              step="100"
              :placeholder="String(plannedOf(other))"
              :title="$t('plan.otherRestAmount')"
              class="w-20 bg-transparent py-1 text-right text-sm tabular-nums text-highlighted outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              :aria-label="$t('plan.amount')"
              @input="onRuleInput(other)"
            >
            <span class="text-xs text-muted">{{ DEFAULT_CURRENCY }}</span>
          </label>
          <span v-else class="shrink-0 px-2 text-sm tabular-nums text-muted" :title="$t('plan.otherRest')">
            {{ restPercent }}%
          </span>
          <span v-if="!byAmount" class="hidden w-28 shrink-0 text-right text-sm tabular-nums text-muted sm:block">
            {{ income > 0 ? formatMoney(plannedOf(other), null, false) : '—' }}
          </span>
          <UButton
            :icon="other.is_default ? 'i-heroicons-star-solid' : 'i-heroicons-star'"
            color="neutral"
            variant="ghost"
            size="xs"
            :class="other.is_default ? 'text-amber-500 hover:text-amber-600' : 'opacity-60 group-hover:opacity-100'"
            :aria-pressed="other.is_default"
            :aria-label="$t(other.is_default ? 'plan.default' : 'plan.makeDefault')"
            :title="$t(other.is_default ? 'plan.default' : 'plan.makeDefault')"
            @click="toggleDefault('expense', other)"
          />
          <span class="w-6 shrink-0" />
        </div>
        <p v-if="!byAmount" class="mt-2 text-xs text-dimmed">{{ $t('plan.otherRest') }}</p>
      </section>

      <!-- Income categories -->
      <section class="panel p-5 sm:p-6">
        <header class="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-semibold text-highlighted">{{ $t('plan.incomeTitle') }}</h2>
            <p class="text-sm text-muted">{{ $t('plan.incomeDesc') }}</p>
          </div>
          <UButton icon="i-heroicons-plus" color="neutral" variant="outline" size="sm" :loading="savingCategory" @click="add('category')">
            {{ $t('common.add') }}
          </UButton>
        </header>

        <p v-if="categories.length === 0" class="rounded-xl border border-dashed border-default p-6 text-center text-sm text-muted">
          {{ $t('plan.noIncomeCategories') }}
        </p>
        <ul v-else ref="categoriesEl" class="-mx-2 flex flex-col">
          <li v-for="category in categories" :key="category.id" class="group flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-elevated/50">
            <!-- Other stays last, so it has no grip. -->
            <span v-if="category.is_other" class="w-4 shrink-0" />
            <span v-else class="drag-handle cursor-grab text-dimmed active:cursor-grabbing" :title="$t('plan.drag')">
              <UIcon name="i-lucide-grip-vertical" class="size-4" />
            </span>
            <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: categoryHex(category.color) }" />
            <input
              v-model="category.label"
              type="text"
              class="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-medium text-highlighted outline-none focus:bg-elevated"
              :placeholder="$t('plan.incomePlaceholder')"
              :aria-label="$t('plan.name')"
              @input="onCategoryInput(category)"
            >
            <!-- The default: where a new entry with no category goes when its
                 name has no history. Filled for the one that is; a tap on
                 it again leaves the list with none. -->
            <UButton
              :icon="category.is_default ? 'i-heroicons-star-solid' : 'i-heroicons-star'"
              color="neutral"
              variant="ghost"
              size="xs"
              :class="category.is_default ? 'text-amber-500 hover:text-amber-600' : 'opacity-60 group-hover:opacity-100'"
              :aria-pressed="category.is_default"
              :aria-label="$t(category.is_default ? 'plan.default' : 'plan.makeDefault')"
              :title="$t(category.is_default ? 'plan.default' : 'plan.makeDefault')"
              @click="toggleDefault('income', category)"
            />
            <span v-if="category.is_other" class="w-6 shrink-0" />
            <UButton
              v-else
              icon="i-heroicons-trash"
              color="neutral"
              variant="ghost"
              size="xs"
              class="opacity-60 group-hover:opacity-100 hover:text-error"
              :aria-label="$t('common.delete')"
              @click="remove('category', category.id)"
            />
          </li>
        </ul>
      </section>
    </div>
  </fieldset>
</template>
