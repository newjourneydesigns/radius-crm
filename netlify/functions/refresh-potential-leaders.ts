import { schedule } from '@netlify/functions';
import { scheduledFunctionsDisabled } from '../../lib/netlify/scheduledFunctionsDisabled';

/**
 * Netlify Scheduled Function — rebuilds the saved Potential Leaders report.
 *
 * Runs daily at 11:40 UTC (~5:40 AM Central in winter), after the 11:00 full
 * attendance sync, so the report people open in the morning already holds last
 * night's attendance. One call per look-back, each its own request so a slow
 * one cannot take the others down with it.
 *
 * If a run fails, nothing breaks: the page rebuilds the report itself when the
 * saved copy is more than a day and a half old.
 */
const WINDOWS = ['3m', '6m', '12m'];

const handler = schedule('40 11 * * *', async () => {
  if (scheduledFunctionsDisabled()) {
    return { statusCode: 200, body: 'scheduled functions disabled on this site' };
  }

  const appUrl = process.env.URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error('CRON_SECRET is not configured; skipping the potential leaders refresh.');
    return { statusCode: 500, body: JSON.stringify({ error: 'CRON_SECRET missing' }) };
  }

  const results = await Promise.all(WINDOWS.map(async (window) => {
    try {
      const response = await fetch(`${appUrl}/api/potential-leaders/overview/?window=${window}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cronSecret}` },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) console.error(`Potential leaders refresh failed for ${window}:`, body);
      return { window, ok: response.ok, circles: body.circles ?? null };
    } catch (error) {
      console.error(`Potential leaders refresh errored for ${window}:`, error);
      return { window, ok: false, circles: null };
    }
  }));

  const failed = results.filter((result) => !result.ok);
  return { statusCode: failed.length ? 500 : 200, body: JSON.stringify({ results }) };
});

export { handler };
