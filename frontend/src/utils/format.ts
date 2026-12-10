const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatInr(amount: number): string {
  return inr.format(amount);
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}