import type {
  CreateDebtEntryPayload,
  CreateDebtPayload,
  Debt,
  UpdateDebtPayload,
} from "#shared/schemas/debt";

// Debts: money lent or borrowed, kept apart from transactions. Each change
// is an entry in the debt's history; every call here shows its notice and
// then refreshes the page's data.
export const useDebts = () => {
  const { t } = useI18n();
  const notice = useNotice();
  const { apiFetch } = useAuth();

  const reasonOf = (error: unknown) => {
    const data = (error as { data?: { message?: string } } | null)?.data;
    return typeof data?.message === "string" ? data.message : undefined;
  };

  const run = async (request: () => Promise<unknown>, done: string, failed: string) => {
    try {
      await request();
      notice.done(t(done));
      await refreshNuxtData();
      return true;
    }
    catch (error) {
      notice.failed(t(failed), reasonOf(error));
      return false;
    }
  };

  const listDebts = () => apiFetch<Debt[]>("/api/debts");

  const createDebt = (input: CreateDebtPayload) =>
    run(() => apiFetch("/api/debts", { method: "POST", body: input }),
      "debts.toast.added", "debts.toast.addError");

  const updateDebt = (id: number, input: UpdateDebtPayload) =>
    run(() => apiFetch(`/api/debts/${id}` as string, { method: "PUT", body: input }),
      "debts.toast.updated", "debts.toast.updateError");

  const deleteDebt = (id: number) =>
    run(() => apiFetch(`/api/debts/${id}` as string, { method: "DELETE" }),
      "debts.toast.deleted", "debts.toast.deleteError");

  const addEntry = (id: number, input: CreateDebtEntryPayload) =>
    run(() => apiFetch(`/api/debts/${id}/entries` as string, { method: "POST", body: input }),
      "debts.toast.changed", "debts.toast.changeError");

  const deleteEntry = (id: number, entryId: number) =>
    run(() => apiFetch(`/api/debts/${id}/entries/${entryId}` as string, { method: "DELETE" }),
      "debts.toast.entryDeleted", "debts.toast.entryDeleteError");

  return { listDebts, createDebt, updateDebt, deleteDebt, addEntry, deleteEntry };
};
