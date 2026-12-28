import { Badge, Button, SidePanel, Spinner, SurfaceNotice } from '@offerpath/ui';

import { errorMessage } from '../client';
import { formatDateTime } from '../logic';
import { useReceiptImage } from '../queries';
import type { ApplicationDetail } from '../types';

/** Statuses that mean the application was sent. */
export const SENT_STATUSES = ['APPLIED', 'INTERVIEW', 'OFFER'];

/**
 * What a sent application ends in: when it was sent, the on-screen evidence
 * the apply run saw (it never claims success without it), the screenshot of
 * that page, and what was sent. `surface="web"`: the screenshot stays on the
 * desktop, so the web says so instead of showing it.
 */
export function Receipt({
  detail,
  surface = 'desktop',
  onOpen,
}: {
  detail: ApplicationDetail;
  surface?: 'desktop' | 'web';
  /** Opens the application's full page (interviews, replies, notes). */
  onOpen?: () => void;
}) {
  const { application, job, resume, coverLetter } = detail;
  const sent = SENT_STATUSES.includes(application.status);
  const screenshot = application.evidenceScreenshot ?? null;
  const image = useReceiptImage(screenshot, surface === 'desktop' && sent);
  const words = coverLetter?.text.trim() ? coverLetter.text.trim().split(/\s+/).length : 0;
  const byEmail = !!job.applyEmail;

  return (
    <SidePanel
      eyebrow="Receipt"
      title={
        sent
          ? `${application.manualCompleted ? 'Marked as applied' : byEmail ? 'Email sent' : 'Applied'} ${formatDateTime(application.appliedAt ?? application.updatedAt)}`
          : 'Not sent'
      }
      tone={sent ? 'default' : 'dashed'}
      action={
        onOpen ? (
          <Button size="sm" variant="ghost" icon="arrowRight" onClick={onOpen}>
            Open the application
          </Button>
        ) : null
      }
      labelledBy={`receipt-${application.id}`}
    >
      <div className="col g3" aria-label="Receipt">
        {sent ? (
          application.evidence ? (
            <div className="col g1">
              <span className="t-eyebrow">What the page said</span>
              <blockquote
                className="t-body selectable"
                style={{
                  margin: 0,
                  padding: '10px 14px',
                  borderLeft: '3px solid var(--success)',
                  background: 'var(--success-subtle)',
                  borderRadius: 'var(--r-sm)',
                }}
              >
                {application.evidence}
              </blockquote>
            </div>
          ) : (
            <p className="t-small text-muted" style={{ margin: 0 }}>
              {application.manualCompleted
                ? 'You sent this one yourself and marked it as applied.'
                : 'No on-screen evidence was recorded.'}
            </p>
          )
        ) : (
          <p className="t-small text-muted" style={{ margin: 0 }}>
            {application.status === 'REJECTED'
              ? 'You rejected it. Nothing was sent.'
              : application.status === 'APPROVED' || application.status === 'APPLYING'
                ? 'Approved. The receipt appears here when your desktop has sent it.'
                : 'Nothing was sent.'}
          </p>
        )}

        {sent && screenshot ? (
          surface === 'web' ? (
            <SurfaceNotice kind="desktop" compact title="Screenshot on your desktop" />
          ) : image.isLoading ? (
            <Spinner size="sm" label="Loading the screenshot" />
          ) : image.data ? (
            <img
              src={image.data}
              alt={`Screenshot of ${job.company}'s confirmation`}
              style={{
                width: '100%',
                maxHeight: 420,
                objectFit: 'contain',
                objectPosition: 'top left',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-md)',
                background: 'var(--surface-2)',
              }}
            />
          ) : (
            <p className="t-caption" style={{ margin: 0 }}>
              The screenshot could not be opened
              {image.error ? `: ${errorMessage(image.error)}` : ''}.
            </p>
          )
        ) : sent && !application.manualCompleted ? (
          <p className="t-caption" style={{ margin: 0 }}>
            No screenshot was taken for this one.
          </p>
        ) : null}

        <div className="col g1">
          <span className="t-eyebrow">{sent ? 'What was sent' : 'What would be sent'}</span>
          <ul className="t-small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>
              {resume ? `${resume.label}${resume.userEdited ? ' (edited by you)' : ''}` : 'No CV'}
            </li>
            {coverLetter ? <li>Cover letter, {words} words</li> : null}
            <li>
              {application.answers.length}{' '}
              {application.answers.length === 1 ? 'form answer' : 'form answers'}
            </li>
            {byEmail ? <li>An email to {application.email?.to || job.applyEmail}</li> : null}
          </ul>
        </div>
        {application.applicationUrl ? (
          <div className="row g2 items-center wrap">
            <Badge variant={sent ? 'success' : 'neutral'}>{sent ? 'Sent' : 'Not sent'}</Badge>
            <span className="t-caption" style={{ overflowWrap: 'anywhere' }}>
              {application.applicationUrl}
            </span>
          </div>
        ) : null}
      </div>
    </SidePanel>
  );
}
