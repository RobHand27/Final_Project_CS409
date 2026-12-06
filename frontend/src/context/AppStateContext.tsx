import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PLATFORMS } from '../data/platforms';
import type { CalendarView, ModalState, Platform, PlatformId } from '../types/duely';
import { getToday, moveCalendarDate } from '../utils/date';

const PLATFORMS_QUERY_KEY = ['platforms'] as const;
const CONNECTED_PLATFORMS_QUERY_KEY = ['connectedPlatforms'] as const;

interface AppStateContextValue {
  platforms: Platform[];
  connectedPlatforms: Set<PlatformId>;
  currentDate: Date;
  visibleDate: Date;
  currentView: CalendarView;
  setCurrentView: (view: CalendarView) => void;
  stepDate: (direction: -1 | 1) => void;
  resetToToday: () => void;
  onboardingName: string;
  setOnboardingName: (name: string) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  modal: ModalState | null;
  openModal: (title: string, text: string, confirmText?: string, onConfirm?: () => void) => void;
  closeModal: () => void;
  requestPlatformConnection: (platform: Platform) => void;
  confirmDisconnect: (platform: Platform) => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [currentDate] = useState<Date>(() => getToday());
  const [visibleDate, setVisibleDate] = useState<Date>(() => new Date(currentDate));
  const [currentView, setCurrentView] = useState<CalendarView>('month');
  const [onboardingName, setOnboardingName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);

  const { data: platforms = PLATFORMS } = useQuery<Platform[]>({
    queryKey: PLATFORMS_QUERY_KEY,
    queryFn: () => PLATFORMS,
    initialData: PLATFORMS,
    staleTime: Infinity,
  });

  const { data: connectedList = [] } = useQuery<PlatformId[]>({
    queryKey: CONNECTED_PLATFORMS_QUERY_KEY,
    queryFn: () =>
      queryClient.getQueryData<PlatformId[]>(CONNECTED_PLATFORMS_QUERY_KEY) ?? [],
    initialData: [],
    staleTime: Infinity,
  });

  const connectedPlatforms = useMemo(
    () => new Set<PlatformId>(connectedList),
    [connectedList],
  );

  const toggleConnectionMutation = useMutation({
    mutationFn: async ({ id, connect }: { id: PlatformId; connect: boolean }) => {
      const current =
        queryClient.getQueryData<PlatformId[]>(CONNECTED_PLATFORMS_QUERY_KEY) ?? [];
      if (connect) {
        return current.includes(id) ? current : [...current, id];
      }
      return current.filter((item) => item !== id);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(CONNECTED_PLATFORMS_QUERY_KEY, next);
    },
  });

  const openModal = useCallback(
    (title: string, text: string, confirmText?: string, onConfirm?: () => void) => {
      setModal({ title, text, confirmText, onConfirm });
    },
    [],
  );

  const closeModal = useCallback(() => {
    setModal(null);
  }, []);

  const requestPlatformConnection = useCallback(
    (platform: Platform) => {
      openModal(
        `Connect ${platform.name}`,
        'This prototype simulates a connection. It will not open an external sign-in or transfer data.',
        'Connect in demo',
        () => {
          toggleConnectionMutation.mutate({ id: platform.id, connect: true });
        },
      );
    },
    [openModal, toggleConnectionMutation],
  );

  const confirmDisconnect = useCallback(
    (platform: Platform) => {
      openModal(
        `Disconnect ${platform.name}?`,
        'This only removes the simulated connection in this prototype.',
        'Disconnect',
        () => {
          toggleConnectionMutation.mutate({ id: platform.id, connect: false });
        },
      );
    },
    [openModal, toggleConnectionMutation],
  );

  const stepDate = useCallback(
    (direction: -1 | 1) => {
      setVisibleDate((prev) => moveCalendarDate(prev, currentView, direction));
    },
    [currentView],
  );

  const resetToToday = useCallback(() => {
    setVisibleDate(new Date(currentDate));
  }, [currentDate]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const value = useMemo<AppStateContextValue>(
    () => ({
      platforms,
      connectedPlatforms,
      currentDate,
      visibleDate,
      currentView,
      setCurrentView,
      stepDate,
      resetToToday,
      onboardingName,
      setOnboardingName,
      sidebarOpen,
      setSidebarOpen,
      toggleSidebar,
      modal,
      openModal,
      closeModal,
      requestPlatformConnection,
      confirmDisconnect,
    }),
    [
      platforms,
      connectedPlatforms,
      currentDate,
      visibleDate,
      currentView,
      stepDate,
      resetToToday,
      onboardingName,
      sidebarOpen,
      toggleSidebar,
      modal,
      openModal,
      closeModal,
      requestPlatformConnection,
      confirmDisconnect,
    ],
  );

  return (
    <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return ctx;
}
