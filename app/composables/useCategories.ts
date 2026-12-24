// Single source of truth for the two reference lists — expense
// categories (sales-split rules) and income categories — shared by the
// transaction form's dropdowns and the categories management page.
//
// Smart cache: each list is fetched once (ensure*) and served from
// useState afterwards. Invalidation is event-based, not time-based — the
// CRUD helpers persist to the API and then update the cached array in
// place, so an edit IS the cache update and every consumer stays fresh
// without a watcher mirror. refresh() forces a reload for the rare
// external-change case (another tab, MCP, …).
import { hasAmount, type PlanMode } from "#shared/utils/plan";

export interface SplitRule {
  id: number
  label: string
  percent: number
  // Its amount a month, used when the plan is by amounts (planMode); its
  // percent when by shares (shared/utils/plan.ts).
  amount: number | null
  color: string
  // The one a new expense takes when created without a category and
  // nothing of its name came before. At most one per list.
  is_default: boolean
  // "Other": every user's, last, never deleted; its plan is what the rest
  // leave. Also where an entry goes when nothing else is marked default.
  is_other: boolean
}

export interface IncomeCategory {
  id: number
  label: string
  color: string
  is_default: boolean
  is_other: boolean
}

export const useCategories = () => {
  const { t } = useI18n();
  const { apiFetch } = useAuth();

  const splitRules = useState<SplitRule[]>("categories_split_rules", () => []);
  const incomeCategories = useState<IncomeCategory[]>("categories_income", () => []);
  const splitLoaded = useState<boolean>("categories_split_loaded", () => false);
  // How every expense category is planned: shares of the income or amounts.
  const planMode = useState<PlanMode>("categories_plan_mode", () => "percent");
  const incomeLoaded = useState<boolean>("categories_income_loaded", () => false);
  const savingRule = useState<boolean>("categories_saving_rule", () => false);
  const savingCategory = useState<boolean>("categories_saving_category", () => false);

  // ---- loads (fetch-once unless forced) -----------------------------------
  const loadSplitRules = async (force = false) => {
    if (!force && splitLoaded.value) return;
    try {
      const data = await apiFetch<{ rules: SplitRule[], mode: PlanMode }>("/api/sales-split");
      splitRules.value = data.rules ?? [];
      planMode.value = data.mode ?? "percent";
      splitLoaded.value = true;
    } catch { /* leave cache as-is; a later ensure retries while unloaded */ }
  };
  const ensureSplitRules = () => loadSplitRules(false);

  const loadIncomeCategories = async (force = false) => {
    if (!force && incomeLoaded.value) return;
    try {
      incomeCategories.value = await apiFetch<IncomeCategory[]>("/api/income-categories") ?? [];
      incomeLoaded.value = true;
    } catch { /* leave cache as-is */ }
  };
  const ensureIncomeCategories = () => loadIncomeCategories(false);

  const ensureLoaded = () => Promise.all([ensureSplitRules(), ensureIncomeCategories()]);
  const refresh = () => Promise.all([loadSplitRules(true), loadIncomeCategories(true)]);

  // Seed both lists from data fetched elsewhere (e.g. the /api/overview
  // BFF) and mark them loaded, so the fetch-once cache treats them as
  // populated and no extra per-list request is made.
  const hydrate = (data: { splitRules?: SplitRule[], incomeCategories?: IncomeCategory[], planMode?: PlanMode }) => {
    if (data.splitRules) {
      splitRules.value = data.splitRules;
      splitLoaded.value = true;
    }
    if (data.planMode) planMode.value = data.planMode;
    if (data.incomeCategories) {
      incomeCategories.value = data.incomeCategories;
      incomeLoaded.value = true;
    }
  };

  // ---- expense categories (sales-split rules) CRUD ------------------------
  const addRule = async () => {
    savingRule.value = true;
    try {
      const rule = await apiFetch<SplitRule>("/api/sales-split", {
        method: "POST",
        body: { label: t("plan.newExpenseCategory"), percent: 10 },
      });
      splitRules.value = [...splitRules.value, rule];
    } finally { savingRule.value = false; }
  };

  // Persist an edit. The bound object already lives in `splitRules`, so
  // the cache is current; this just writes it through to the server.
  const updateRule = (rule: SplitRule) => {
    // An emptied amount field is '' (v-model.number): no amount, not 0.
    const amount = hasAmount(rule) ? rule.amount : null;
    return apiFetch(`/api/sales-split/${rule.id}`, {
      method: "PUT",
      // Other's share is what the rest leave, not its own; its amount is.
      body: rule.is_other ? { label: rule.label, amount } : { label: rule.label, percent: rule.percent, amount },
    });
  };

  // Plan every category by shares or by amounts. Going to amounts, each
  // category without one starts at what its share comes to of `income`.
  const setPlanMode = async (mode: PlanMode, income: number) => {
    const data = await apiFetch<{ rules: SplitRule[], mode: PlanMode }>("/api/sales-split/mode", {
      method: "PUT",
      body: { mode, income },
    });
    splitRules.value = data.rules;
    planMode.value = data.mode;
  };

  const removeRule = async (id: number) => {
    await apiFetch(`/api/sales-split/${id}`, { method: "DELETE" });
    splitRules.value = splitRules.value.filter((r) => r.id !== id);
  };

  // Persist a new ordering (position = array index) and adopt the server's
  // canonical reordered list.
  const reorderRules = async (ids: number[]) => {
    const { rules } = await apiFetch<{ rules: SplitRule[] }>("/api/sales-split/reorder", {
      method: "PUT",
      body: { ids },
    });
    if (rules) splitRules.value = rules;
  };

  // ---- income categories CRUD ---------------------------------------------
  const addCategory = async () => {
    savingCategory.value = true;
    try {
      const cat = await apiFetch<IncomeCategory>("/api/income-categories", {
        method: "POST",
        body: { label: t("plan.newIncomeCategory") },
      });
      incomeCategories.value = [...incomeCategories.value, cat];
    } finally { savingCategory.value = false; }
  };

  const updateCategory = (cat: IncomeCategory) =>
    apiFetch(`/api/income-categories/${cat.id}`, {
      method: "PUT",
      body: { label: cat.label },
    });

  const removeCategory = async (id: number) => {
    await apiFetch(`/api/income-categories/${id}`, { method: "DELETE" });
    incomeCategories.value = incomeCategories.value.filter((c) => c.id !== id);
  };

  const reorderCategories = async (ids: number[]) => {
    const rows = await apiFetch<IncomeCategory[]>("/api/income-categories/reorder", {
      method: "PUT",
      body: { ids },
    });
    if (rows) incomeCategories.value = rows;
  };

  // Make a category its list's default, or (on === false) leave the list
  // without one. The server clears the old default in the same write; the
  // cache does the same here, so the stars move at once.
  const setDefault = async (type: "income" | "expense", id: number, on: boolean) => {
    const list = type === "expense" ? splitRules : incomeCategories;
    const before = list.value.map((c) => c.is_default);
    for (const c of list.value) c.is_default = on && c.id === id;
    try {
      await apiFetch(`/api/${type === "expense" ? "sales-split" : "income-categories"}/${id}`, {
        method: "PUT",
        body: { is_default: on },
      });
    }
    catch (error) {
      list.value.forEach((c, i) => (c.is_default = before[i] ?? false));
      throw error;
    }
  };

  // The categories a transaction of `type` can take, in the user's order.
  const categoriesFor = (type: "income" | "expense") =>
    type === "expense" ? splitRules.value : incomeCategories.value;

  // A category's colour. Keyed by type as well as id: the two lists are
  // separate tables, so an income and an expense category can share an id.
  const colorOf = (type: "income" | "expense", id: number) =>
    categoryHex(categoriesFor(type).find((c) => c.id === id)?.color);

  return {
    planMode,
    setPlanMode,
    splitRules,
    incomeCategories,
    categoriesFor,
    colorOf,
    savingRule,
    savingCategory,
    ensureSplitRules,
    ensureIncomeCategories,
    ensureLoaded,
    hydrate,
    refresh,
    addRule,
    updateRule,
    removeRule,
    reorderRules,
    addCategory,
    updateCategory,
    removeCategory,
    reorderCategories,
    setDefault,
  };
};
