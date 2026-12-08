import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isApiError } from '../api/client';
import { logoutMutationKey, queryKeys } from './keys';

/** When any request reports the session is gone, clear the user so RequireAuth redirects to /login. */
function handleUnauthorized(err: unknown, key?: readonly unknown[]) {
  if (isApiError(err, 401) && key?.[0] !== 'me') {
    queryClient.setQueryData(queryKeys.me, null);
  }
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (err, query) => handleUnauthorized(err, query.queryKey) }),
  mutationCache: new MutationCache({
    onError: (err, _variables, _context, mutation) => {
      if (mutation.options.mutationKey !== logoutMutationKey) handleUnauthorized(err);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => !(isApiError(err) && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});
