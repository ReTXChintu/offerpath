import { useAgentStatus } from '@offerpath/hunt';
import { SidePanel, SurfaceNotice } from '@offerpath/ui';

/** What the rules say, in one plain sentence. */
export function autoApplySentence(rules: {
  on: boolean;
  minScore: number;
  dailyCap: number;
}): string {
  return rules.on
    ? `On: matches of ${rules.minScore} or more are approved by your desktop, up to ${rules.dailyCap} a day. It stops on new questions, and email applications always wait for you.`
    : `Off: every application waits for your approval. When on, it would approve matches of ${rules.minScore} or more, up to ${rules.dailyCap} a day.`;
}

/**
 * Auto-apply's rules, view only (the redesign's change 8): the web never has
 * the switch (CLAUDE.md); it shows what the desktop has and where to change it.
 */
export function AutoApplyRules() {
  const status = useAgentStatus();
  const rules = status.data?.autoApply;
  return (
    <SidePanel title="Auto-apply rules" eyebrow="View only" labelledBy="auto-apply-h">
      <div className="t-small text-secondary">
        {rules ? autoApplySentence(rules) : 'Your desktop shows its rules here when it is online.'}
      </div>
      <SurfaceNotice kind="desktop" compact title="Change them in the desktop app" />
    </SidePanel>
  );
}
