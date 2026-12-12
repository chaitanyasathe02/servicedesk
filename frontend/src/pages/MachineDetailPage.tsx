import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CircleOff } from 'lucide-react';
import { getMachine } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { Machine } from '../api/types';
import { MachineOrders } from '../components/MachineOrders';
import { Alert } from '../components/ui/Alert';
import { buttonClasses } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { errorText } from '../utils/format';

const backLink = (
  <Link to="/machines" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
    <ArrowLeft aria-hidden="true" className="h-4 w-4" />
    Back to machines
  </Link>
);

export function MachineDetailPage() {
  const { code = '' } = useParams();
  const [machine, setMachine] = useState<Machine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMachine(null);
    setError(null);
    setNotFound(false);
    getMachine(code)
      .then((data) => {
        if (!cancelled) setMachine(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.statusCode === 404) setNotFound(true);
        else setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (notFound) {
    return (
      <EmptyState
        icon={CircleOff}
        message="Machine not found"
        action={
          <Link to="/machines" className={buttonClasses('secondary')}>
            Back to machines
          </Link>
        }
      />
    );
  }

  return (
    <section className="space-y-5">
      {backLink}
      {error && <Alert variant="error">{error}</Alert>}
      {!error && machine === null && <LoadingBlock />}
      {machine && (
        <>
          <PageHeader
            title={`${machine.machineCode} · ${machine.displayName}`}
            subtitle={machine.location}
          />
          <MachineOrders machineCode={machine.machineCode} />
        </>
      )}
    </section>
  );
}
