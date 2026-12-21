// Deletes the webhooks a local instance created in Paddle, Polar, Creem and Dodo Payments, so
// they do not keep calling a tunnel that is gone. local-instance.sh runs it; it only touches
// webhooks whose address starts with the given one.
//
//   node --env-file-if-exists=.env.local scripts/remove-webhooks.mjs https://<tunnel>
const instanceUrl = process.argv[2];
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
];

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
