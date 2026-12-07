import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Button } from 'react-bootstrap';
import { Topbar } from '../../components/Topbar';
import { CourseSwatch, FullPageSpinner, QueryError } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { CONNECTABLE_PLATFORMS } from '../../lib/platforms';
import { useAssignments, useCourses } from '../../queries/domain';
import { PlannedPlatformCards, PlatformCard } from './PlatformCards';
import { SyllabusImportModal } from './SyllabusImportModal';
import { useConnectFlow } from './useConnectFlow';

export function ConnectionsPage() {
  useDocumentTitle('Connections');
  const flow = useConnectFlow();
  const assignments = useAssignments();
  const courses = useCourses();
  const [importing, setImporting] = useState(false);

  const syllabusDates = useMemo(
    () => (assignments.data ?? []).filter((a) => a.platform === 'syllabus').sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [assignments.data],
  );
  const courseById = new Map((courses.data ?? []).map((c) => [c.id, c]));

  return (
    <>
      <Topbar>
        <h1 className="page-title">Connections</h1>
      </Topbar>
      <main className="page-body">
        <section aria-labelledby="platforms-title" className="mb-5">
          <h2 className="h4" id="platforms-title">
            Homework platforms
          </h2>
          <p className="text-body-secondary">Duely reads assignment names, due dates and descriptions. It never submits or changes anything.</p>
          {flow.connections.isPending ? (
            <FullPageSpinner label="Loading platforms…" />
          ) : flow.connections.isError ? (
            <QueryError error={flow.connections.error} onRetry={() => flow.connections.refetch()} what="your platforms" />
          ) : (
            <div className="platform-grid">
              {CONNECTABLE_PLATFORMS.map((p) => (
                <PlatformCard
                  key={p}
                  platform={p}
                  connection={flow.connections.data?.find((c) => c.platform === p)}
                  pending={flow.pendingPlatform === p}
                  onConnect={() => flow.start(p)}
                  onDisconnect={() => flow.requestDisconnect(p)}
                />
              ))}
              <PlannedPlatformCards />
            </div>
          )}
        </section>

        <section aria-labelledby="syllabus-section-title" className="panel">
          <div className="d-flex flex-wrap align-items-start gap-3">
            <div className="flex-grow-1">
              <h2 className="h4 mb-1" id="syllabus-section-title">
                Exam and project dates
              </h2>
              <p className="text-body-secondary mb-0">Dates that are not on any homework platform, read from your course syllabi.</p>
            </div>
            <Button onClick={() => setImporting(true)}>Import dates from a syllabus</Button>
          </div>
          <hr />
          {syllabusDates.length === 0 ? (
            <p className="text-body-secondary mb-0">No syllabus dates added yet.</p>
          ) : (
            <ul className="list-unstyled mb-0 syllabus-list">
              {syllabusDates.map((a) => (
                <li key={a.id}>
                  <CourseSwatch course={courseById.get(a.courseId)} />
                  <strong>{courseById.get(a.courseId)?.code}</strong> {a.title}
                  <span className="text-body-secondary"> · {format(new Date(a.dueAt), 'EEE, MMM d, h:mm a')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      {flow.modals}
      <SyllabusImportModal show={importing} onHide={() => setImporting(false)} />
    </>
  );
}
