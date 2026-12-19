"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import { ApiError } from "@/lib/api/client";
import { registerServiceWorker } from "@/lib/push";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Client errors (401, 404, 422...) won't fix themselves; retry only server/network errors.
        retry: (failures, error) =>
          !(error instanceof ApiError && error.status < 500) && failures < 2,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  // The service worker shows reminders; registering early keeps it ready.
  useEffect(() => void registerServiceWorker(), []);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
