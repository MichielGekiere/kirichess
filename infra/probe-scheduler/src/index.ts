// Starts ops-probes.yml through GitHub's workflow_dispatch API on a Cloudflare cron.
//
// GitHub's own `schedule:` trigger on this repo slipped to two or three runs a day in December
// 2026 (gaps up to 23.7h against an hourly cron), long enough to trip the 12-hour heartbeats even
// though every run that did start passed. A workflow_dispatch event starts within seconds, so the
// clock lives here and the probe itself stays in scripts/*.sh, unchanged.
//
// A failed dispatch throws, which marks the cron invocation as failed in the Workers dashboard and
// logs. Nothing else alerts on it directly: if dispatches stop, the Better Stack heartbeats go quiet
// and send their email, which is the signal this whole chain already relies on.

export default {
  async scheduled(controller, env): Promise<void> {
    const url =
      `https://api.github.com/repos/${env.GITHUB_REPOSITORY}` +
      `/actions/workflows/${env.GITHUB_WORKFLOW}/dispatches`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "kirichess-probe-scheduler",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: env.GITHUB_REF }),
    });

    if (!response.ok) {
      // GitHub's error bodies are a short JSON message; cap it anyway rather than trust that.
      const detail = (await response.text()).slice(0, 500);
      console.error(
        JSON.stringify({
          message: "workflow_dispatch failed",
          status: response.status,
          cron: controller.cron,
          detail,
        }),
      );
      throw new Error(`workflow_dispatch returned ${response.status}`);
    }

    // Drain the (empty or small) body so the connection is released.
    await response.body?.cancel();
    console.log(
      JSON.stringify({
        message: "workflow_dispatch sent",
        status: response.status,
        cron: controller.cron,
        workflow: env.GITHUB_WORKFLOW,
      }),
    );
  },
} satisfies ExportedHandler<Env>;
