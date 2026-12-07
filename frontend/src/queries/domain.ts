import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { domainApi } from '../api/endpoints';
import type { Assignment, AssignmentStatus, ConnectablePlatformId, PlannedBlock, ScannedDate } from '../api/types';
import { queryKeys } from './keys';

export const useCourses = () => useQuery({ queryKey: queryKeys.courses, queryFn: domainApi.courses });
export const useAssignments = () => useQuery({ queryKey: queryKeys.assignments, queryFn: domainApi.assignments });
export const useCalendarNotes = () =>
  useQuery({ queryKey: queryKeys.calendarNotes, queryFn: domainApi.calendarNotes, staleTime: Infinity });
export const useConnections = () => useQuery({ queryKey: queryKeys.connections, queryFn: domainApi.connections });
export const useSyncState = () => useQuery({ queryKey: queryKeys.sync, queryFn: domainApi.syncState });
export const usePlanBlocks = () => useQuery({ queryKey: queryKeys.planBlocks, queryFn: domainApi.planBlocks });
export const useSyllabi = () => useQuery({ queryKey: queryKeys.syllabi, queryFn: domainApi.syllabi });

/** Data that changes whenever platforms are (dis)connected or synced. */
function useInvalidateCalendarData() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      [queryKeys.assignments, queryKeys.courses, queryKeys.connections, queryKeys.sync, queryKeys.planBlocks].map((queryKey) =>
        qc.invalidateQueries({ queryKey }),
      ),
    );
}

/** Optimistically patches an assignment, rolling back if the server rejects it. */
export function useUpdateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; status?: AssignmentStatus; estimateHours?: number }) =>
      domainApi.updateAssignment(id, patch),
    onMutate: async ({ id, ...patch }) => {
      await qc.cancelQueries({ queryKey: queryKeys.assignments });
      const previous = qc.getQueryData<Assignment[]>(queryKeys.assignments);
      qc.setQueryData<Assignment[]>(queryKeys.assignments, (list) => list?.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(queryKeys.assignments, context.previous);
    },
    onSuccess: (updated) => {
      qc.setQueryData<Assignment[]>(queryKeys.assignments, (list) => list?.map((a) => (a.id === updated.id ? updated : a)));
    },
  });
}

export function useConnectPlatform() {
  const invalidate = useInvalidateCalendarData();
  return useMutation({
    mutationFn: ({ platform, feedUrl }: { platform: ConnectablePlatformId; feedUrl?: string }) =>
      domainApi.connect(platform, feedUrl === undefined ? undefined : { feedUrl }),
    onSuccess: invalidate,
  });
}

export function useDisconnectPlatform() {
  const invalidate = useInvalidateCalendarData();
  return useMutation({
    mutationFn: (platform: ConnectablePlatformId) => domainApi.disconnect(platform),
    onSuccess: invalidate,
  });
}

export function useSyncNow() {
  const qc = useQueryClient();
  const invalidate = useInvalidateCalendarData();
  return useMutation({
    mutationFn: domainApi.syncNow,
    onSuccess: (state) => {
      qc.setQueryData(queryKeys.sync, state);
      return invalidate();
    },
  });
}

export function useSuggestPlan() {
  return useMutation({ mutationFn: domainApi.suggestPlan });
}

export function useCommitPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { from: string; to: string; blocks: PlannedBlock[] }) =>
      domainApi.commitPlan({
        from: input.from,
        to: input.to,
        blocks: input.blocks.map(({ assignmentId, date, hours }) => ({ assignmentId, date, hours })),
      }),
    onSuccess: (blocks) => qc.setQueryData(queryKeys.planBlocks, blocks),
  });
}

export function useScanSyllabus() {
  return useMutation({ mutationFn: (id: string) => domainApi.scanSyllabus(id) });
}

export function useImportSyllabusDates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ syllabusId, dates }: { syllabusId: string; dates: ScannedDate[] }) =>
      domainApi.importSyllabusDates(syllabusId, dates),
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: queryKeys.assignments }), qc.invalidateQueries({ queryKey: queryKeys.courses })]),
  });
}

export function useUndoSyllabusImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => domainApi.undoSyllabusImport(batchId),
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: queryKeys.assignments }), qc.invalidateQueries({ queryKey: queryKeys.courses })]),
  });
}
