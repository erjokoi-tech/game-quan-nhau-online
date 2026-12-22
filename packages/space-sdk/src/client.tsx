import { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { ActionsModule } from "./index";

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5_000,
    },
  },
});

type FailureNoticeFormatter = (error: unknown, message: string) => string;

let failureNoticeFormatter: FailureNoticeFormatter | null = null;

export function setFailureNoticeText(formatter: FailureNoticeFormatter): void {
  failureNoticeFormatter = formatter;
}

function formatError(error: unknown, fallbackMessage: string): string {
  if (failureNoticeFormatter) {
    try {
      return failureNoticeFormatter(error, fallbackMessage);
    } catch {
      return fallbackMessage;
    }
  }
  return fallbackMessage;
}

export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor?: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor: backgroundColor ?? "transparent",
        pointerEvents: "none",
        zIndex: 50,
      }}
    />
  );
}

export type ActionClient<T extends ActionsModule> = {
  [K in keyof T]: (
    args: z.input<T[K]["request"]>,
  ) => Promise<z.output<T[K]["response"]>>;
};

export type ApiRequest<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TClient extends Record<string, (args: any) => Promise<any>>,
  K extends keyof TClient,
> = Parameters<TClient[K]>[0];

export type ApiResponse<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TClient extends Record<string, (args: any) => Promise<any>>,
  K extends keyof TClient,
> = Awaited<ReturnType<TClient[K]>>;

export function createActionClient<T extends ActionsModule>(
  endpoint = "./actions",
): ActionClient<T> {
  const target = {} as ActionClient<T>;
  return new Proxy(target, {
    get(_obj, prop) {
      if (typeof prop !== "string") return undefined;
      return async (args?: unknown) => {
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: prop, args: args ?? {} }),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Network error";
          throw new Error(formatError(err, msg));
        }
        let data: unknown = null;
        try {
          data = await res.json();
        } catch {
          if (!res.ok) {
            throw new Error(formatError(null, `HTTP ${res.status}`));
          }
          throw new Error(formatError(null, "Invalid JSON response from server"));
        }
        if (!res.ok) {
          const errMsg =
            data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
              ? (data as { error: string }).error
              : `HTTP ${res.status}`;
          throw new Error(formatError(data, errMsg));
        }
        return data;
      };
    },
  });
}
