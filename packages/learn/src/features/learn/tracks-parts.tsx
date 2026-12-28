import { LearnLink, learnPaths } from '../../context';

import { useHelps } from './tracks';

/**
 * "Helps: Gravity interview": which upcoming interviews a lesson is on the
 * Learn track of (the redesign: every lesson shows the interview it helps).
 * Gold, because it is for something that waits for the user.
 */
export function HelpsChip({ pluginId, lessonId }: { pluginId: string; lessonId: string }) {
  const helps = useHelps().get(`${pluginId}/${lessonId}`);
  if (!helps?.length) return null;
  const first = helps[0]!;
  return (
    <LearnLink
      to={learnPaths.learnTrack(first.prepId)}
      className="lp-helps"
      aria-label={`Helps: ${helps.map((h) => h.label).join(', ')}`}
    >
      Helps: {first.label}
      {helps.length > 1 ? ` +${helps.length - 1}` : ''}
    </LearnLink>
  );
}
