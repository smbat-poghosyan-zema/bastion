import { ArrowLeft, ArrowRight } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface StepNavigationProps {
  onBack: () => void;
  onNext: () => void;
}

/** Shared back/next navigation for wizard steps. */
export function StepNavigation({ onBack, onNext }: StepNavigationProps) {
  return (
    <div className="flex justify-between pt-2">
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft className="size-4" />
        Back
      </Button>
      <Button onClick={onNext}>
        Next
        <ArrowRight className="size-4" />
      </Button>
    </div>
  );
}
