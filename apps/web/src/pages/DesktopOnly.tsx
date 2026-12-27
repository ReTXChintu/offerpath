import { PageLayout, SurfaceNotice } from '@offerpath/ui';

/**
 * A desktop-only feature's address on the web (docs/surfaces.md): it says
 * so, and why, instead of an empty page.
 */
export function DesktopOnlyPage({ title, why }: { title: string; why: string }) {
  return (
    <PageLayout title={title}>
      <SurfaceNotice
        kind="desktop"
        actions={
          <a className="btn btn-secondary btn-sm" href="/settings?section=downloads">
            Get the desktop app
          </a>
        }
      >
        {why} Open Offerpath on your Windows desktop to use it.
      </SurfaceNotice>
    </PageLayout>
  );
}
