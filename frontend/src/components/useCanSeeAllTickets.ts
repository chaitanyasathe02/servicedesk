import { useEffect, useState } from 'react';
import { getMyTicketVisibility } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';

// Whether the visibility setting lets the signed-in user see all tickets in their scope.
// The backend enforces this; the frontend only uses it to hide options the user cannot use.
export function useCanSeeAllTickets(): boolean {
  const { user } = useAuth();
  const userId = user?.id;
  const [canSeeAll, setCanSeeAll] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getMyTicketVisibility()
      .then((res) => {
        if (!cancelled) setCanSeeAll(res.canSeeAllTickets);
      })
      .catch(() => {
        if (!cancelled) setCanSeeAll(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return canSeeAll;
}
