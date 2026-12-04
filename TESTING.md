# Manual test plan

## 0. Prerequisites

- [ ] A PRTG instance with API v2 enabled, reachable on port 1616 (HTTPS) or 1615 (HTTP)
- [ ] An API key with token type **Scripting** and access level **Full** (needed for acknowledge, pause, resume, scan). Create it under Account Settings > My Account > API Keys.
- [ ] A **test sensor** you can change without disturbing anyone, e.g. a Ping sensor on a test device
- [ ] Docker Desktop running

## 1. Check the API assumptions (2 min, read-only)

```bash
export PRTG_URL=https://<host>:1616
read -rs PRTG_API_KEY && export PRTG_API_KEY     # paste the key, press Enter
PRTG_INSECURE=1 ./scripts/smoke-test.sh          # PRTG_INSECURE=1 only for self-signed certificates
```

All checks must be ✅. A ❌ on a filter check means the filter syntax differs from what the node builds. Note the error message.

## 2. Start n8n with the node

```bash
npm run dev
```

Open http://localhost:5678 and create the owner account. Any values work, since the data stays local in `~/.n8n-node-cli`.

> Inside the container, `localhost` is the container itself. If PRTG runs on your Mac, use `https://host.docker.internal:1616` as the Server URL.

## 3. Credentials

- [ ] Create new credentials: **PRTG API**, with the Server URL and API key. Enable "Ignore SSL Issues" if needed.
- [ ] Saving shows "Connection tested successfully"
- [ ] With a wrong API key, saving shows an error

## 4. Read operations

Import `test/workflows/prtg-read-only.dev.json` (Workflows > Import from File, or copy the file content and paste it on an empty canvas), select the credentials in each PRTG node, then click **Execute Workflow**.

> In dev mode, n8n loads the node from its custom folder as `CUSTOM.prtg`. The file `prtg-read-only.json` uses `n8n-nodes-prtg.prtg` and only works once the package is installed from npm. In dev mode it shows "Install this node to use it".

- [ ] Status Summary returns counts per status
- [ ] Sensors: Get Many returns 3 simplified sensors (id, name, status, parentName, …)
- [ ] Sensor: Get and Sensor: Channel Data work with the ID from the previous node
- [ ] Alarms: Get Many returns only Down, Down (Partial), and Warning sensors
- [ ] Devices: Get Many / Device: Get return devices. Check whether `host` is filled.
- [ ] With **Simplify** off, the node returns the raw API response
- [ ] The sensor picker ("From List") shows sensors, and searching by name works

## 5. Write operations on the test sensor

In a new PRTG node, choose **From List** and select the test sensor.

- [ ] **Pause** with 5 minutes and the message "n8n test" → the sensor is paused in PRTG and shows the message
- [ ] **Resume** → the sensor is active again
- [ ] **Scan Now** → PRTG updates "last scan"
- [ ] **Acknowledge Alarm**: first set the sensor to Down in PRTG with *Simulate Error Status*, then acknowledge it → status Down (Acknowledged)
- [ ] Error case: a nonexistent ID such as `999999` gives a clear error message

## 6. Trigger

Create a new workflow with **PRTG Trigger** (Trigger On: New Alarm + Alarm Cleared, Poll Times: Every Minute) and add a Filter of type **Parent ID** with the ID of the test device.

- [ ] **Fetch Test Event** with an existing alarm returns sample data
- [ ] Activate the workflow. The first poll fires nothing, because it only records the baseline.
- [ ] *Simulate Error Status* on the test sensor → within about 1 minute, one execution with `event: "alarm"`
- [ ] No more executions while the sensor stays Down
- [ ] Resume the sensor (end the simulation) → one execution with `event: "cleared"` and the current status
- [ ] Deactivate the workflow when you're done

## 7. Optional: AI agent

Workflow: Chat Trigger → AI Agent (any chat model) → tool **PRTG**.

- [ ] "Which sensors are down right now?" → the agent calls Get Many with a status filter and answers correctly

## Record your findings

For every ❌, note the node, operation, parameters, and the full error message (or the API response). That is enough to fix the issue.
