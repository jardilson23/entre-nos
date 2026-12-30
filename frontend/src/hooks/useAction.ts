import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../components/ui";
import { currentMonth } from "../utils/format";
import { useState } from "react";

/** Mutação com feedback (toast) e atualização de todos os dados em tela. */
export function useAction<A = void, R = unknown>(fn: (a: A) => Promise<R>, opts?: { success?: string; onSuccess?: (r: R) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await qc.invalidateQueries();
      if (opts?.success) toast(opts.success);
      opts?.onSuccess?.(r);
    },
    onError: (e: Error) => toast(e.message, "error"),
  });
}

export function useMonth(initial = currentMonth()) {
  return useState(initial);
}
