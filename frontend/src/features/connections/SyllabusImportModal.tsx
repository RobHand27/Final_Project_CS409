import { useState } from 'react';
import { format } from 'date-fns';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router';
import type { ScannedDate, Syllabus } from '../../api/types';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/ToastProvider';
import { InlineSpinner, QueryError } from '../../components/ui';
import { dayKeyOf } from '../../lib/dates';
import { useCourses, useImportSyllabusDates, useScanSyllabus, useSyllabi, useUndoSyllabusImport } from '../../queries/domain';

export function SyllabusImportModal({ show, onHide }: { show: boolean; onHide: () => void }) {
  const [resetKey, setResetKey] = useState(0);
  return (
    <Modal show={show} onHide={onHide} onExited={() => setResetKey((k) => k + 1)} centered size="lg" aria-labelledby="syllabus-title">
      <SyllabusImportSteps key={resetKey} onDone={onHide} />
    </Modal>
  );
}

function SyllabusImportSteps({ onDone }: { onDone: () => void }) {
  const syllabi = useSyllabi();
  const courses = useCourses();
  const scan = useScanSyllabus();
  const importDates = useImportSyllabusDates();
  const undo = useUndoSyllabusImport();
  const toast = useToast();
  const navigate = useNavigate();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [found, setFound] = useState<ScannedDate[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  const syllabusId = selectedId ?? syllabi.data?.[0]?.id ?? null;
  const syllabus = syllabi.data?.find((s) => s.id === syllabusId);
  const codeOf = (s: Syllabus | undefined) => courses.data?.find((c) => c.id === s?.courseId)?.code ?? s?.courseId.toUpperCase() ?? '';

  const runScan = () => {
    if (!syllabusId) return;
    scan.mutate(syllabusId, {
      onSuccess: (dates) => {
        setFound(dates);
        setChecked(new Set(dates.map((d) => d.id)));
      },
    });
  };

  const add = () => {
    if (!syllabusId || !found) return;
    const dates = found.filter((d) => checked.has(d.id));
    importDates.mutate(
      { syllabusId, dates },
      {
        onSuccess: ({ batchId, count }) => {
          onDone();
          const first = [...dates].sort((a, b) => a.at.localeCompare(b.at))[0];
          navigate(`/calendar/month${first ? `?date=${dayKeyOf(first.at)}` : ''}`);
          toast({
            message: `${count} ${count === 1 ? 'date' : 'dates'} added to your calendar.`,
            action: {
              label: 'Undo',
              onClick: () =>
                undo.mutate(batchId, {
                  onSuccess: () => toast({ message: 'Removed the syllabus dates.' }),
                  onError: (err) => toast({ message: `Couldn’t undo. ${errorMessage(err)}`, variant: 'danger' }),
                }),
            },
          });
        },
      },
    );
  };

  if (found) {
    const count = checked.size;
    return (
      <>
        <Modal.Header closeButton>
          <Modal.Title as="h2" id="syllabus-title" className="h5">
            Found {found.length} {found.length === 1 ? 'date' : 'dates'} in the {codeOf(syllabus)} syllabus
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {importDates.isError && <Alert variant="danger">Couldn’t add the dates. {errorMessage(importDates.error)}</Alert>}
          {found.length === 0 ? (
            <p className="mb-0">No exam or project dates were found in this syllabus.</p>
          ) : (
            <>
              <p className="text-body-secondary">Untick anything that looks wrong before adding.</p>
              <div className="choice-list">
                {found.map((d) => (
                  <Form.Check key={d.id} id={`scan-${d.id}`} className={`choice ${checked.has(d.id) ? 'is-selected' : ''}`}>
                    <Form.Check.Input
                      checked={checked.has(d.id)}
                      onChange={(e) =>
                        setChecked((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(d.id);
                          else next.delete(d.id);
                          return next;
                        })
                      }
                    />
                    <Form.Check.Label>
                      <strong>{d.title}</strong> · {format(new Date(d.at), 'EEE, MMM d, h:mm a')}
                      <span className="d-block small text-body-secondary">
                        page {d.page}: “{d.quote}”
                      </span>
                    </Form.Check.Label>
                  </Form.Check>
                ))}
              </div>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setFound(null)} disabled={importDates.isPending}>
            Back
          </Button>
          <Button onClick={add} disabled={count === 0 || importDates.isPending}>
            {importDates.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            Add {count} {count === 1 ? 'date' : 'dates'} to calendar
          </Button>
        </Modal.Footer>
      </>
    );
  }

  return (
    <>
      <Modal.Header closeButton>
        <Modal.Title as="h2" id="syllabus-title" className="h5">
          Import dates from a syllabus
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p className="text-body-secondary">Pick a syllabus Duely found in your courses, or upload one.</p>
        {scan.isError && <Alert variant="danger">Couldn’t read that syllabus. {errorMessage(scan.error)}</Alert>}
        {syllabi.isPending ? (
          <InlineSpinner label="Looking for syllabi…" />
        ) : syllabi.isError ? (
          <QueryError error={syllabi.error} onRetry={() => syllabi.refetch()} what="syllabi" />
        ) : (
          <div className="choice-list" role="radiogroup" aria-label="Syllabus">
            {syllabi.data.map((s) => (
              <Form.Check key={s.id} type="radio" id={`syllabus-${s.id}`} name="syllabus" className={`choice ${s.id === syllabusId ? 'is-selected' : ''}`}>
                <Form.Check.Input type="radio" checked={s.id === syllabusId} onChange={() => setSelectedId(s.id)} disabled={scan.isPending} />
                <Form.Check.Label>
                  <strong>{codeOf(s)}</strong> · {s.fileName}
                  <span className="d-block small text-body-secondary">found on {s.source}</span>
                </Form.Check.Label>
              </Form.Check>
            ))}
            <Form.Check type="radio" id="syllabus-upload" name="syllabus" className="choice is-disabled" disabled>
              <Form.Check.Input type="radio" disabled />
              <Form.Check.Label>
                Upload a PDF…
                <span className="d-block small text-body-secondary">Coming in a later version</span>
              </Form.Check.Label>
            </Form.Check>
          </div>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onDone} disabled={scan.isPending}>
          Cancel
        </Button>
        <Button onClick={runScan} disabled={!syllabusId || scan.isPending}>
          {scan.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
          {scan.isPending ? 'Scanning…' : 'Scan for dates'}
        </Button>
      </Modal.Footer>
    </>
  );
}
