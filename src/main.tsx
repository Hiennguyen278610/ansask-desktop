import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { AppProviders } from '@/app/providers';
import '@/shared/styles/globals.css';

const Entry = import.meta.env.MODE === 'web'
  ? lazy(() => import('@/features/web-auth/WebAuthApp'))
  : lazy(async () => {
    const { router } = await import('@/app/router');
    return { default: () => <RouterProvider router={router} /> };
  });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <Suspense fallback={null}><Entry /></Suspense>
    </AppProviders>
  </StrictMode>,
);
