import type { NursingSession, NursingSide } from '@/utils/storage';

export type BedsideTimerProps = {
  partial: boolean;
  babyName: string;
  session: NursingSession;
  leftSeconds: number;
  rightSeconds: number;
  onChange: (action: NursingSide | 'pause') => void;
  onFinish: () => void;
  onBack: () => void;
};

export function useBedsideTimer(_sessionId?: string) {
  return { visible: false, partial: false, close: () => {} };
}

export function BedsideTimer(_props: BedsideTimerProps) {
  return null;
}
