import type { ProposalStatus } from '@/lib/types';
import { STATUS_LABELS } from '@/lib/format';
import { Badge, type Tone } from './ui';

// The colour of the badge for each status.
const TONE_OF_STATUS: Record<ProposalStatus, Tone> = {
  DRAFT_DB: 'neutral',
  DRAFT: 'info',
  OPEN: 'ok',
  CLOSED: 'warn',
  FINALISED: 'ok',
  FAILED: 'bad',
};

// A small coloured label with the status of a proposal, for example "Voting open".
export function StatusBadge({ status }: { status: ProposalStatus }) {
  return (
    <Badge tone={TONE_OF_STATUS[status]} testId="proposal-status">
      {STATUS_LABELS[status]}
    </Badge>
  );
}
