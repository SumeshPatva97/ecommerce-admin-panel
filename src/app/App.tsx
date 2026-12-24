import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { bootstrapSession, initSession, ReauthProvider } from '@/features/auth';
import { routes } from '@/routes';

import { createQueryClient } from './queryClient';

export function AppProviders({
  queryClient,
  children,
}: {
  queryClient: ReturnType<typeof createQueryClient>;
  children: ReactNode;
}) {
  useEffect(() => {
    const stopSession = initSession(queryClient);
    void bootstrapSession();
    return stopSession;
  }, [queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <ReauthProvider>{children}</ReauthProvider>
    </QueryClientProvider>
  );
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(() => createBrowserRouter(routes));
  return (
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
