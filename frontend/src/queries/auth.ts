import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

/** Drop any data cached for a previous user before showing this one's */
function signIn(qc: QueryClient, user: User) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  qc.setQueryData(queryKeys.me, user);
}

/** Creates the account and signs the user in (there's no email verification step) */
export function useSignup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: authApi.signup, onSuccess: (user) => signIn(qc, user) });
}

/** The questions a user can choose from. They never change while the app is open. */
export function useSecurityQuestions() {
  return useQuery({ queryKey: queryKeys.securityQuestions, queryFn: authApi.securityQuestions, staleTime: Infinity });
}

export function useSetSecurityQuestions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.setSecurityQuestions,
    onSuccess: (user) => qc.setQueryData(queryKeys.me, user),
  });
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
    onSuccess: (user) => signIn(qc, user),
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
