import { MessageSquare } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { addComment } from '../../api/endpoints';
import type { TicketDetail } from '../../api/types';
import { errorText, formatDate } from '../../utils/format';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardTitle } from '../ui/Card';
import { Textarea } from '../ui/Field';

export function TicketComments({
  ticket,
  onChanged,
}: {
  ticket: TicketDetail;
  onChanged: (updated: TicketDetail, message: string) => void;
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChanged(await addComment(ticket.id, body.trim()), 'Comment added.');
      setBody('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Comments ({ticket.comments.length})</CardTitle>
      {ticket.comments.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <MessageSquare aria-hidden="true" className="h-4 w-4" />
          No comments yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {ticket.comments.map((c) => (
            <li
              key={c.id}
              className={`rounded-xl border p-4 text-sm ${
                c.fromDirector ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">{c.author.fullName}</span>
                {c.fromDirector && <Badge tone="amber">Director</Badge>}
                <span>{formatDate(c.createdAt)}</span>
              </p>
              <p className="whitespace-pre-wrap break-words text-slate-800">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      {ticket.allowedActions.includes('comment') && (
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <label htmlFor="new-comment" className="sr-only">
            Add a comment
          </label>
          <Textarea
            id="new-comment"
            required
            rows={3}
            maxLength={2000}
            placeholder="Add a comment"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Alert variant="error" messages={error ? [error] : []} />
          <Button type="submit" loading={busy} disabled={!body.trim()}>
            Add comment
          </Button>
        </form>
      )}
    </Card>
  );
}
