import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ErrorBoundary } from 'react-error-boundary';
import App from './App';
import AppErrorFallback from './components/common/AppErrorFallback';
import { reloadAfterDeploy } from './utils/reloadAfterDeploy';
import { reportError, watchForErrors } from './utils/telemetry';
// Initialises i18next before the first render, so no screen paints untranslated.
import './i18n';
import '@fontsource-variable/golos-text';
import './styles/global.css';

const isDevelopment = import.meta.env.DEV;

reloadAfterDeploy();
watchForErrors();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000, // five minutes
      gcTime: 10 * 60 * 1000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary FallbackComponent={AppErrorFallback} onError={reportError}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
      {isDevelopment && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  </React.StrictMode>
);
