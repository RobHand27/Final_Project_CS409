import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_app/study')({
  component: StudyPlanPage,
});

function StudyPlanPage() {
  return (
    <div className="list-view">
      <div className="empty-state">
        <h3>No assignments to plan yet</h3>
        <p>
          Connect a platform or import a syllabus to start building a study
          plan.
        </p>
      </div>
    </div>
  );
}
