import { useMemo } from 'react';
import { Form } from 'react-bootstrap';
import { NavLink } from 'react-router';
import type { PlatformId } from '../api/types';
import { useAssignments, useConnections, useCourses } from '../queries/domain';
import { PLATFORMS } from '../lib/platforms';
import { useFilters } from '../state/FiltersContext';
import { BrandMark, CourseSwatch, PlatformBadge } from './ui';

const NAV = [
  { to: '/calendar', label: 'Calendar', icon: '▦' },
  { to: '/plan', label: 'Study plan', icon: '✎' },
  { to: '/connections', label: 'Connections', icon: '⇄' },
];

export function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const courses = useCourses();
  const assignments = useAssignments();
  const connections = useConnections();
  const filters = useFilters();

  const todoCount = useMemo(() => {
    const byCourse = new Map<string, number>();
    const byPlatform = new Map<string, number>();
    for (const a of assignments.data ?? []) {
      if (a.status !== 'todo') continue;
      byCourse.set(a.courseId, (byCourse.get(a.courseId) ?? 0) + 1);
      byPlatform.set(a.platform, (byPlatform.get(a.platform) ?? 0) + 1);
    }
    return { byCourse, byPlatform };
  }, [assignments.data]);

  const platforms: PlatformId[] = [
    ...(connections.data ?? []).map((c) => c.platform),
    ...((assignments.data ?? []).some((a) => a.platform === 'syllabus') ? (['syllabus'] as const) : []),
  ];

  return (
    <div className="sidebar-inner">
      <div className="d-none d-lg-block mb-4">
        <BrandMark />
      </div>

      <nav aria-label="Main">
        <ul className="sidebar-nav">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} onClick={onNavigate} className="sidebar-link">
                <span aria-hidden="true" className="sidebar-icon">
                  {item.icon}
                </span>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {(courses.data?.length ?? 0) > 0 && (
        <fieldset className="sidebar-section">
          <legend className="sidebar-heading">Courses</legend>
          {courses.data!.map((c) => (
            <Form.Check key={c.id} id={`filter-course-${c.id}`} className="sidebar-check">
              <Form.Check.Input checked={!filters.hiddenCourses.includes(c.id)} onChange={() => filters.toggleCourse(c.id)} />
              <Form.Check.Label>
                <CourseSwatch course={c} />
                <span className="flex-grow-1">{c.code}</span>
                <span className="sidebar-count" aria-label={`${todoCount.byCourse.get(c.id) ?? 0} to do`}>
                  {todoCount.byCourse.get(c.id) ?? 0}
                </span>
              </Form.Check.Label>
            </Form.Check>
          ))}
        </fieldset>
      )}

      {platforms.length > 0 && (
        <fieldset className="sidebar-section">
          <legend className="sidebar-heading">Platforms</legend>
          {platforms.map((p) => (
            <Form.Check key={p} id={`filter-platform-${p}`} className="sidebar-check">
              <Form.Check.Input checked={!filters.hiddenPlatforms.includes(p)} onChange={() => filters.togglePlatform(p)} />
              <Form.Check.Label>
                <PlatformBadge platform={p} />
                <span className="flex-grow-1">{PLATFORMS[p].name}</span>
                <span className="sidebar-count" aria-label={`${todoCount.byPlatform.get(p) ?? 0} to do`}>
                  {todoCount.byPlatform.get(p) ?? 0}
                </span>
              </Form.Check.Label>
            </Form.Check>
          ))}
        </fieldset>
      )}

      {(courses.data?.length ?? 0) > 0 && (
        <>
          <Form.Check
            type="switch"
            id="filter-hide-completed"
            className="sidebar-section"
            label="Hide completed"
            checked={filters.hideCompleted}
            onChange={(e) => filters.setHideCompleted(e.target.checked)}
          />
          <p className="small text-body-secondary mt-3 mb-0">Numbers show assignments still to do.</p>
        </>
      )}
    </div>
  );
}
