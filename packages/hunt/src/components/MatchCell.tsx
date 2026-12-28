import { MatchChip } from '@offerpath/ui';

/**
 * A job's match in a list: the `MatchChip` ("86 match"), "Not a fit" under it
 * when the analysis said the job isn't relevant, or "Not analyzed" before.
 */
export function MatchCell({
  score,
  relevant,
}: {
  score: number | null | undefined;
  relevant?: boolean | null;
}) {
  if (score === null || score === undefined) return <span className="t-caption">Not analyzed</span>;
  return (
    <span className="col g1 items-start">
      <MatchChip value={score} />
      {relevant === false ? <span className="t-caption">Not a fit</span> : null}
    </span>
  );
}
