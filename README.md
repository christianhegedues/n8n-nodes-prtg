# n8n-nodes-prtg

This is an n8n community node. It lets you use [PRTG Network Monitor](https://www.paessler.com/prtg) in your n8n workflows.

PRTG Network Monitor by Paessler monitors the availability, usage, and bandwidth of entire IT infrastructures. This package talks to the **PRTG API v2**. Use it to read sensor and device status, pull channel data, acknowledge alarms, pause monitoring during maintenance, and start workflows when sensors go down.

This is an independent community project and is not affiliated with or endorsed by Paessler.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Operations

### PRTG

| Resource | Operations |
| --- | --- |
| Sensor | Acknowledge Alarm, Get, Get Channel Data, Get Many, Pause, Resume, Scan Now |
| Device | Get, Get Many, Pause, Resume, Scan Now |
| Sensor Status Summary | Get (for everything, or for a single probe, group, or device) |

You can filter **Get Many** by status, name, parent object, tag, or a custom filter expression in [PRTG API v2 filter syntax](https://www.paessler.com/support/prtg/api/v2/overview#filter). If **Simplify** is enabled, the node returns flat objects with the most relevant fields.

AI agents can use the node as a tool, for example to answer "Which sensors are down right now?" or to acknowledge an alarm.

### PRTG Trigger

The trigger polls PRTG and starts the workflow when sensors:

- **New Alarm:** enter one of the watched statuses (default: Down, Down (Partial)), or move between them, e.g. Warning → Down.
- **Alarm Cleared:** leave the watched statuses because they recovered, were acknowledged or paused, or were deleted. The output contains the sensor's current status, or `status: null` if the sensor was deleted. If the sensor's current state cannot be loaded, the output contains an `error` field instead.

The first poll after you activate the workflow only records the alarms that already exist, so it doesn't fire for them. A manual test run returns the current alarms as sample data.

## Credentials

You need a PRTG installation with the new UI and API v2 enabled. API v2 is served by the PRTG application server on port 1616 (HTTPS) or 1615 (HTTP).

1. In PRTG, go to **Account Settings > My Account > API Keys** and create a key with token type **Scripting**. Pick the access level you need: *Read* for reading, *Acknowledge* for acknowledging alarms, and *Write* for pausing, resuming, and scanning.
2. In n8n, create **PRTG API** credentials:
   - **Server URL:** e.g. `https://prtg.example.com:1616`, without `/api/v2`
   - **API Key:** the key from step 1
   - **Ignore SSL Issues:** enable this only if your server uses a self-signed certificate

n8n tests the credentials with `GET /api/v2/version`.

## Compatibility

- Built and linted with `@n8n/node-cli` 1.4 against `n8n-workflow` 3.x.
- Requires a PRTG version that provides API v2. The list endpoints for sensors and devices are available since PRTG 24.3.100.

The PRTG API v2 marks the list endpoints for sensors and devices as **experimental** (`/api/v2/experimental/...`), so Paessler may change them in future releases. All other endpoints this package uses are stable.

## Usage

**Typical workflow:** PRTG Trigger (New Alarm) → look up the owner of the device → post to Slack or open a ticket → acknowledge the alarm in PRTG with a link to the ticket.

**Status values:** filters use PRTG's lowercase filter tokens such as `down`, while the API returns uppercase status values such as `DOWN` or `DOWN_ACKNOWLEDGED`. Keep this in mind when you compare statuses in IF or Switch nodes.

**Durations:** acknowledgements and pauses take minutes. `0` means indefinitely.

## Development

```bash
npm install
npm run dev      # starts n8n with the node on http://localhost:5678 (needs Docker or Podman)
npm run lint
npm test         # builds and runs the unit tests
```

## Resources

* [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
* [PRTG API v2 overview](https://www.paessler.com/support/prtg/api/v2/overview)
* [PRTG API v2 reference](https://www.paessler.com/support/prtg/api/v2/oas/index.html)
* [PRTG manual: API keys](https://www.paessler.com/manuals/prtg/api_keys)

## Version history

### 0.1.0

Initial release: PRTG node (sensors, devices, sensor status summary) and PRTG Trigger (new and cleared alarms).

## License

[MIT](LICENSE)
