export function monitorWorkflow({ frequency, expected, limit }) {
  const cron = new Map([
    ["hourly", "17 * * * *"],
    ["daily", "17 9 * * *"],
    ["weekly", "17 9 * * 1"],
  ]).get(frequency);
  if (!cron) throw Error("Choose hourly, daily or weekly.");
  if (!Number.isInteger(expected) || expected < 200 || expected > 599)
    throw Error("Enter an HTTP status from 200 to 599.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 15000)
    throw Error("Use a time limit from 1 to 15000 ms.");
  return [
    "name: Relay health check",
    "on:",
    "  workflow_dispatch: {}",
    "  schedule:",
    "    - cron: '" + cron + "'",
    "permissions:",
    "  contents: read",
    "jobs:",
    "  health:",
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 3",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "        with:",
    "          persist-credentials: false",
    "      - uses: actions/setup-node@v4",
    "        with:",
    "          node-version: 24",
    "      - name: Check health once",
    "        env:",
    "          RELAY_HEALTH_URL: ${{ secrets.RELAY_HEALTH_URL }}",
    "        shell: bash",
    "        run: |",
    "          set -eu",
    "          node --input-type=module <<'JS'",
    '          import { target } from "./relay-monitor.mjs"',
    "          try {",
    "            const url = new URL(target(process.env.RELAY_HEALTH_URL))",
    '            if (url.protocol !== "https:" || url.search) throw Error()',
    "          } catch {",
    '            console.error("Set RELAY_HEALTH_URL to an HTTPS URL without credentials, query or fragment.")',
    "            process.exit(1)",
    "          }",
    "          JS",
    '          node ./relay-monitor.mjs "$RELAY_HEALTH_URL" 60 ' +
      expected +
      " " +
      limit +
      " --once",
    "",
  ].join("\n");
}
