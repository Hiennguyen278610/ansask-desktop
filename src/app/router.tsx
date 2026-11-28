import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import type { InfiniteData } from '@tanstack/react-query';
import type { ExamSummary, Subject, TimeCursor } from '@/domain/types';
import { useSessionStore } from '@/features/exam-taking/store/session.store';
import { AppLayout } from '@/layouts/AppLayout';
import { FullscreenLayout } from '@/layouts/FullscreenLayout';
import { AiGuidePage } from '@/pages/AiGuidePage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DonatePage } from '@/pages/DonatePage';
import { ExamDetailPage } from '@/pages/ExamDetailPage';
import { ExamEditorPage } from '@/pages/ExamEditorPage';
import { ExamListPage } from '@/pages/ExamListPage';
import { ExamResultPage } from '@/pages/ExamResultPage';
import { ExamTakingPage } from '@/pages/ExamTakingPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SubjectListPage } from '@/pages/SubjectListPage';
import { TrashPage } from '@/pages/TrashPage';
import { AdminWorkspace } from '@/features/web-auth/AdminWorkspace';
import { examKeys } from '@/services/exam/keys';
import { examService } from '@/services/exam/service';
import { subjectKeys } from '@/services/subject/keys';
import { subjectService } from '@/services/subject/service';
import type { Page } from '@/shared/api/types';
import { queryClient } from './query-client';

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    crumb?: (match: { loaderData: any }) => string;
    headerMode?: 'default' | 'custom';
  }
}

const rootRoute = createRootRoute();

const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  component: AppLayout,
});

const fullscreenLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_fullscreen',
  component: FullscreenLayout,
});

const dashboardRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/',
  component: DashboardPage,
  staticData: { crumb: () => 'Tổng quan' },
});

const examsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/exams',
  staticData: { crumb: () => 'Đề bài' },
});

const examsIndexRoute = createRoute({
  getParentRoute: () => examsRoute,
  path: '/',
  component: SubjectListPage,
});

const subjectRoute = createRoute({
  getParentRoute: () => examsRoute,
  path: '$subjectId',
  loader: async ({ params }) => {
    if (import.meta.env.MODE === 'web') {
      try {
        const subject = await queryClient.query({
          queryKey: subjectKeys.detail(params.subjectId),
          queryFn: () => subjectService.get(params.subjectId),
        });
        return { subjectName: subject.name };
      } catch {
        return { subjectName: 'Môn học' };
      }
    }
    const cached = queryClient.getQueryData<InfiniteData<Page<Subject, TimeCursor>>>(
      subjectKeys.list(),
    );
    const found = cached?.pages.flatMap((p) => p.items).find((s) => s.id === params.subjectId);
    if (found) return { subjectName: found.name };

    try {
      const firstPage = await subjectService.list({ cursor: null, limit: 100 });
      const match = firstPage.items.find((s) => s.id === params.subjectId);
      return { subjectName: match?.name ?? 'Môn học' };
    } catch {
      return { subjectName: 'Môn học' };
    }
  },
  staticData: {
    crumb: ({ loaderData }) => (loaderData as { subjectName?: string } | undefined)?.subjectName ?? 'Môn học',
  },
});

const subjectIndexRoute = createRoute({
  getParentRoute: () => subjectRoute,
  path: '/',
  component: ExamListPage,
});

const examNewRoute = createRoute({
  getParentRoute: () => subjectRoute,
  path: 'new',
  component: () => <ExamEditorPage mode="create" />,
  staticData: { crumb: () => 'Tạo đề', headerMode: 'custom' },
});

const examDetailRoute = createRoute({
  getParentRoute: () => subjectRoute,
  path: '$examId',
  loader: async ({ params }) => {
    try {
      return await queryClient.query({
        queryKey: examKeys.detail(params.examId),
        queryFn: () => examService.get(params.examId),
      });
    } catch {
      return undefined;
    }
  },
  staticData: {
    crumb: ({ loaderData }) => (loaderData as ExamSummary | undefined)?.title ?? 'Chi tiết đề',
  },
});

const examDetailIndexRoute = createRoute({
  getParentRoute: () => examDetailRoute,
  path: '/',
  component: ExamDetailPage,
});

const examEditRoute = createRoute({
  getParentRoute: () => examDetailRoute,
  path: 'edit',
  component: () => <ExamEditorPage mode="edit" />,
  staticData: { crumb: () => 'Sửa đề', headerMode: 'custom' },
});

const examResultRoute = createRoute({
  getParentRoute: () => examDetailRoute,
  path: 'result/$attemptId',
  component: ExamResultPage,
  staticData: { crumb: () => 'Kết quả' },
});

const historyRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/history',
  component: HistoryPage,
  staticData: { crumb: () => 'Lịch sử làm bài' },
});

const guideRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/guide',
  component: AiGuidePage,
  staticData: { crumb: () => 'Hướng dẫn AI' },
});

const settingsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/settings',
  staticData: { crumb: () => 'Cài đặt' },
});

const settingsIndexRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: '/',
  component: SettingsPage,
});

const settingsTrashRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'trash',
  component: TrashPage,
  staticData: { crumb: () => 'Thùng rác' },
});

const settingsDonateRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'donate',
  component: DonatePage,
  staticData: { crumb: () => 'Ủng hộ' },
});

const takeRoute = createRoute({
  getParentRoute: () => fullscreenLayoutRoute,
  path: '/take',
  beforeLoad: () => {
    if (!useSessionStore.getState().session) {
      throw redirect({ to: '/exams' });
    }
  },
  component: ExamTakingPage,
});

const adminModules = ['users', 'sessions', 'recovery'] as const;
export type AdminModule = (typeof adminModules)[number];

const adminRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin',
  validateSearch: (search: Record<string, unknown>): { module?: AdminModule } => {
    const value = search.module;
    return typeof value === 'string' && (adminModules as readonly string[]).includes(value)
      ? { module: value as AdminModule }
      : {};
  },
  beforeLoad: () => { if (import.meta.env.MODE !== 'web') throw redirect({ to: '/' }); },
  component: AdminWorkspace,
  staticData: { crumb: () => 'Quản trị' },
});

const routeTree = rootRoute.addChildren([
  appLayoutRoute.addChildren([
    dashboardRoute,
    adminRoute,
    examsRoute.addChildren([
      examsIndexRoute,
      subjectRoute.addChildren([
        subjectIndexRoute,
        examNewRoute,
        examDetailRoute.addChildren([examDetailIndexRoute, examEditRoute, examResultRoute]),
      ]),
    ]),
    historyRoute,
    guideRoute,
    settingsRoute.addChildren([settingsIndexRoute, settingsTrashRoute, settingsDonateRoute]),
  ]),
  fullscreenLayoutRoute.addChildren([takeRoute]),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
