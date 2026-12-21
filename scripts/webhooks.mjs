// The webhooks of a local instance at the payment providers; instance.sh runs it.
//
//   webhooks.mjs remove <instance url>
//       Deletes the ones that call this address, so nothing keeps calling a tunnel that is gone.
//   webhooks.mjs connect-revenuecat <instance url> <secret>
//       Creates RevenueCat's, unless it exists. The other providers' are created by the instance.
const [command, instanceUrl, secret] = process.argv.slice(2);
if (!instanceUrl?.startsWith("https://")) process.exit(0);

const env = process.env;
const bearer = (key) => ({ Authorization: `Bearer ${key}` });
const providers = [
  {
    name: "Paddle",
    key: env.PADDLE_API_KEY,
    url: "https://sandbox-api.paddle.com/notification-settings",
    headers: bearer(env.PADDLE_API_KEY),
    list: (body) => body.data.map(({ id, destination }) => ({ id, url: destination })),
  },
  {
    name: "Polar",
    key: env.POLAR_ACCESS_TOKEN,
    url: "https://sandbox-api.polar.sh/v1/webhooks/endpoints",
    headers: bearer(env.POLAR_ACCESS_TOKEN),
    list: (body) => body.items,
  },
  {
    name: "Creem",
    key: env.CREEM_API_KEY,
    url: "https://test-api.creem.io/v1/webhooks",
    headers: { "x-api-key": env.CREEM_API_KEY },
    list: (body) => body.items,
  },
  {
    name: "Dodo Payments",
    key: env.DODO_API_KEY,
    url: "https://test.dodopayments.com/webhooks",
    headers: bearer(env.DODO_API_KEY),
    list: (body) => body.data,
  },
  {
    name: "RevenueCat",
    key: env.REVENUECAT_V2_SECRET_KEY,
    url: `https://api.revenuecat.com/v2/projects/${env.REVENUECAT_PROJECT_ID}/integrations/webhooks`,
    headers: bearer(env.REVENUECAT_V2_SECRET_KEY),
    list: (body) => body.items,
  },
];

if (command === "connect-revenuecat") {
  const { url, headers, list } = providers.at(-1);
  const target = `${instanceUrl}/api/webhooks/billing/revenuecat`;
  const existing = await fetch(url, { headers });
  if (!existing.ok) throw new Error(`RevenueCat: ${existing.status} ${await existing.text()}`);
  if (!list(await existing.json()).some((webhook) => webhook.url === target)) {
    const created = await fetch(url, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        name: "br-sample",
        environment: "sandbox",
        url: target,
        authorization_header: `Bearer ${secret}`,
      }),
    });
    if (!created.ok) throw new Error(`RevenueCat: ${created.status} ${await created.text()}`);
  }
  console.log("RevenueCat: connected");
  process.exit(0);
}

for (const { name, key, url, headers, list } of providers) {
  if (!key) continue;
  try {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
    for (const webhook of list(await response.json())) {
      if (!webhook.url?.startsWith(`${instanceUrl}/`)) continue;
      const removed = await fetch(`${url}/${webhook.id}`, { method: "DELETE", headers });
      if (!removed.ok) throw new Error(`${removed.status} ${await removed.text()}`);
      console.log(`${name}: removed the webhook to ${webhook.url}`);
    }
  } catch (error) {
    console.error(`${name}: could not remove the webhook (${error.message})`);
  }
}
