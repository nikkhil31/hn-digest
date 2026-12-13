/** A lead may end in "?", "!" or "…" (trimmed to fit); only add the full stop when it has none. */
export const leadText = (lead: string) => (/[.?!…:]$/.test(lead) ? lead : `${lead}.`);
