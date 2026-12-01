"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { TransportError } from "@/chain/errors";
import { WalletProvider } from "@/wallet/WalletContext";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Only transport failures are worth retrying; a realm error is a real answer.
        retry: (count, err) => err instanceof TransportError && count < 2,
        refetchOnWindowFocus: false,
        throwOnError: false,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <WalletProvider>{children}</WalletProvider>
    </QueryClientProvider>
  );
}
