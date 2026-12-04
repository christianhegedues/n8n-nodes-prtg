import type { IDataObject, INodePropertyOptions } from 'n8n-workflow';

/**
 * Status tokens accepted by the PRTG API v2 filter syntax (enums are unquoted, lowercase).
 * Responses use different, uppercase values such as `DOWN` or `DOWN_ACKNOWLEDGED`.
 */
export const STATUS_OPTIONS: INodePropertyOptions[] = [
  { name: 'Down', value: 'down' },
  { name: 'Down (Acknowledged)', value: 'acknowledged' },
  { name: 'Down (Partial)', value: 'partialdown' },
  { name: 'Paused', value: 'pausedbyuser' },
  { name: 'Unknown', value: 'unknown' },
  { name: 'Unusual', value: 'unusual' },
  { name: 'Up', value: 'up' },
  { name: 'Warning', value: 'warning' },
];

export interface ObjectFilters {
  status?: string[];
  name?: string;
  parentId?: string;
  tag?: string;
  custom?: string;
}

export function stripTrailingSlash(url: string) {
  return url.replace(/\/+$/, '');
}

/**
 * Quotes a text value for the PRTG filter syntax. PRTG has no escape sequence for double quotes
 * inside a value, so they are removed.
 */
export function quote(value: string) {
  return `"${value.replace(/"/g, '').replace(/\\/g, '\\\\')}"`;
}

export function buildStatusFilter(statuses: string[] = []) {
  if (!statuses.length) return undefined;
  return statuses.map((status) => `status = ${status}`).join(' or ');
}

export function combineFilters(parts: Array<string | undefined>) {
  const expressions = parts.map((part) => part?.trim()).filter((part): part is string => !!part);
  if (!expressions.length) return undefined;
  if (expressions.length === 1) return expressions[0];
  return expressions.map((expression) => `(${expression})`).join(' and ');
}

/**
 * Builds the server-side filter. The name filter is not part of it: PRTG's `contains` does not
 * work on names and `matches` only finds whole words, so names are filtered with `filterByName`.
 */
export function buildObjectFilter(filters: ObjectFilters) {
  return combineFilters([
    buildStatusFilter(filters.status),
    filters.parentId ? `parentid = ${quote(filters.parentId)}` : undefined,
    filters.tag ? `basic.tags contains ${quote(filters.tag)}` : undefined,
    filters.custom,
  ]);
}

export function filterByName(objects: IDataObject[], text?: string) {
  const needle = text?.trim().toLowerCase();
  if (!needle) return objects;
  return objects.filter((object) =>
    String(object.name ?? '')
      .toLowerCase()
      .includes(needle),
  );
}

function getSection(object: IDataObject, key: string): IDataObject {
  return (object[key] as IDataObject | undefined) ?? {};
}

export function simplifySensor(sensor: IDataObject) {
  const basic = getSection(sensor, 'basic');
  const parent = getSection(sensor, 'parent');
  return {
    id: sensor.id,
    name: sensor.name,
    status: sensor.status,
    message: sensor.message,
    statusSince: sensor.status_since,
    lastUp: sensor.lastup,
    lastDown: sensor.lastdown,
    kind: sensor.kind_name ?? sensor.kind,
    priority: basic.priority,
    tags: basic.tags,
    parentId: parent.id,
    parentName: parent.name,
  };
}

export function simplifyDevice(device: IDataObject) {
  const basic = getSection(device, 'basic');
  const parent = getSection(device, 'parent');
  return {
    id: device.id,
    name: device.name,
    status: device.status,
    host: basic.host,
    kind: device.kind_name ?? device.kind,
    tags: basic.tags,
    parentId: parent.id,
    parentName: parent.name,
  };
}

export function simplifyChannelMeasurement(measurement: IDataObject) {
  const channel = getSection(measurement, 'channel');
  const last = getSection(measurement, 'last_measurement');
  const unit = getSection(measurement, 'unit');
  return {
    channelId: channel.id,
    channelName: channel.name,
    value: last.display_value,
    unit: unit.display_unit,
    rawValue: last.value,
    timestamp: last.timestamp,
  };
}

/** Sensor ID → status of all sensors that matched the trigger filter during the last poll. */
export type AlarmState = Record<string, string>;

export interface AlarmDiff {
  newAlarms: Array<{ sensor: IDataObject; previousStatus: string | null }>;
  cleared: Array<{ id: string; previousStatus: string }>;
  state: AlarmState;
}

/**
 * Compares the sensors currently in alarm with the state from the previous poll.
 * A sensor counts as a new alarm when it was not in alarm before or its status changed
 * (e.g. warning → down). A sensor is cleared when it no longer matches the filter.
 */
export function diffAlarms(previous: AlarmState, current: IDataObject[]) {
  const state: AlarmState = {};
  const newAlarms: AlarmDiff['newAlarms'] = [];

  for (const sensor of current) {
    const id = String(sensor.id);
    const status = String(sensor.status);
    state[id] = status;
    if (previous[id] !== status) {
      newAlarms.push({ sensor, previousStatus: previous[id] ?? null });
    }
  }

  const cleared = Object.entries(previous)
    .filter(([id]) => !(id in state))
    .map(([id, previousStatus]) => ({ id, previousStatus }));

  return { newAlarms, cleared, state };
}
