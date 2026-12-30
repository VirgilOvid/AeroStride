# AeroStride routing on Railway

**Owner** · Railway administrator. Create one isolated service in the team project. Keep the existing Aero account and cycling services unchanged.

1. In [Railway](https://railway.com/dashboard), open the project. Add a new GitHub service named **aerostride-routes**. Grant the Railway GitHub app access to [VirgilOvid/AeroStride](https://github.com/VirgilOvid/AeroStride/tree/alpha-6). Select **alpha-6** as the source branch. If the dashboard initially selects main, switch it before deploying. The root is the repository root. The Dockerfile and railway.toml are both there. No additional install or start command is needed.
2. In that service, open **Variables → New Variable**. Set `ORS_API_KEY` to the raw Standard key from the [HeiGIT dashboard](https://account.heigit.org/). Use the service's private variable scope. Seal the value if available. A team member can enter it directly, or use your usual password manager's secure sharing. Do not send it in ordinary messages. Do not set an Android signing key, Google key, or Aero account password here.
3. Set **one replica**. Keep the assigned PORT and use the health check at `/healthz`. Review workspace spending controls and the provider quota. Deploy, then open **Settings → Networking → Public Networking → Generate Domain**. Use the generated HTTPS host ending in `.up.railway.app`. Keep the domain assigned while any installed app uses it.
4. Open `https://YOUR-HOST.up.railway.app/healthz`. Expect HTTP 200 with `{"ok":true,"configured":true}`. A false configured flag means the service is up but the key is missing. A true flag only confirms that a value is present. A successful authenticated route is the provider test.
5. Give the Android build owner **only the HTTPS origin** with no trailing slash or path. The build owner sets the [GitHub Actions repository variable](https://github.com/VirgilOvid/AeroStride/settings/variables/actions) `STRIDE_ROUTING_URL` and rebuilds. A domain change requires a new app build. Rotate the HeiGIT key in Railway independently.

## Checks

Run these against your own deployed service. The second command should return **401** with a configured server and makes no routing request. No live account token belongs in a terminal history.

```sh
origin=https://YOUR-HOST.up.railway.app
curl -fsS "$origin/healthz"
curl -i -H 'Content-Type: application/json' --data '{}' "$origin/v1/routes"
```

For the end-to-end check, sign into a test Aero account in the rebuilt app. Open Routes, choose a public start, allow online routes and try a 5 km loop. Then try two pins and Follow paths. Check the returned length, course shape, attribution and any available elevation. The public walking profile does not guarantee safe or open paths. Check the provider dashboard for usage.

## Trust boundary and limits

This service is trusted with the runner's Aero device token. Use only a team-controlled, reviewed deployment. Keep HTTP authorization headers and request bodies out of logs, tracing and analytics. Access to deploy code or change the build origin is sensitive. The Android app calls this fixed HTTPS origin after explicit consent. It refuses redirects. The server sends the bearer token solely to the existing Aero account verification endpoint. It sends only selected coordinates and route options plus the server key to HeiGIT. The route service has no database, and stores no tracks or emails. Its quota counters use a per-process pseudonym.

The limits are 40 provider calls per minute, 2,000 per rolling day and 20 per account per hour, with up to three calls for one loop. Verify limits against the actual HeiGIT plan before inviting testers. Counters reset on restart and are local to one process. A shared limiter and scoped routing credentials should precede wider deployment. On rollback, remove the provider variable or stop routing while retaining control of the domain. Local GPS and GPX continue to work.

[Railway configuration reference](https://docs.railway.com/config-as-code/reference) · [Service variables](https://docs.railway.com/variables) · [HeiGIT API](https://api.heigit.org/)
