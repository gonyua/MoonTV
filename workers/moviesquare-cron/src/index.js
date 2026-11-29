const REFRESH_GROUPS = [
  'core',
  'hot',
  'years_recent',
  'years_mid',
  'years_old',
];

function getBaseUrl(env) {
  return (env.TARGET_BASE_URL || 'https://moontv-ebr.pages.dev').replace(
    /\/+$/,
    ''
  );
}

function getCronSecret(env) {
  return (env.CRON_SECRET || env.MOVIESQUARE_CRON_SECRET || '').trim();
}

async function refreshGroup(baseUrl, secret, group) {
  const url = `${baseUrl}/api/moviesquare/refresh?group=${encodeURIComponent(
    group
  )}`;
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
      },
    });

    const text = await response.text();
    let payload = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text.slice(0, 300) };
    }

    return {
      group,
      ok: response.ok,
      status: response.status,
      durationMs: Date.now() - startedAt,
      succeeded: payload?.succeeded ?? 0,
      failed: payload?.failed ?? 0,
      message: payload?.message || '',
    };
  } catch (error) {
    return {
      group,
      ok: false,
      status: 0,
      durationMs: Date.now() - startedAt,
      succeeded: 0,
      failed: 0,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runAllGroups(env) {
  const baseUrl = getBaseUrl(env);
  const secret = getCronSecret(env);

  if (!secret) {
    throw new Error('Missing CRON_SECRET environment variable on Cron Worker');
  }

  const startedAt = Date.now();
  const groupResults = [];

  for (const group of REFRESH_GROUPS) {
    const result = await refreshGroup(baseUrl, secret, group);
    groupResults.push(result);
  }

  const totalSucceeded = groupResults.reduce(
    (sum, item) => sum + (item.succeeded || 0),
    0
  );
  const totalFailed = groupResults.reduce(
    (sum, item) => sum + (item.failed || 0),
    0
  );

  const summary = {
    target: baseUrl,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    totalSucceeded,
    totalFailed,
    groups: groupResults,
  };

  console.log('[moviesquare-cron]', JSON.stringify(summary));
  return summary;
}

const worker = {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runAllGroups(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/run') {
      return new Response(
        JSON.stringify({
          ok: true,
          message: 'moontv-moviesquare-cron worker is running',
          crons: ['0 10,22 * * * (Beijing 06:00 & 18:00)'],
        }),
        { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const expected = getCronSecret(env);
    const authHeader = request.headers.get('authorization') || '';
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const provided = bearer || (url.searchParams.get('secret') || '').trim();

    if (!expected || !provided || provided !== expected) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    try {
      const summary = await runAllGroups(env);
      return new Response(JSON.stringify({ ok: true, ...summary }, null, 2), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }
      );
    }
  },
};

export default worker;
