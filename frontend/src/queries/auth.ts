import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import type { User } from '../api/types';
import { logoutMutationKey, queryKeys } from './keys';

/** The signed-in user, or null when signed out. Errors other than 401 (e.g. server down) are thrown. */
export function useMe() {
  return useQuery<User | null>({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await authApi.me();
      } catch (err) {
        if (isApiError(err, 401)) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useSignup() {
  return useMutation({ mutationFn: authApi.signup });
}

export function useVerify() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.verify,
    onSuccess: (data) => {
      if (data.user) qc.setQueryData(queryKeys.me, data.user);
    },
  });
}

export function useResendCode() {
  return useMutation({ mutationFn: authApi.resendCode });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: authApi.forgotPassword });
}

export function useResetPassword() {
  return useMutation({ mutationFn: authApi.resetPassword, gcTime: 0 });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (user) => {
      // Drop any data cached for a previous user before showing this one's
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(queryKeys.me, user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: logoutMutationKey,
    mutationFn: authApi.logout,
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(queryKeys.me, null);
    },
  });
}
