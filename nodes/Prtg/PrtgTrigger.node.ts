import type {
  IDataObject,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  IPollFunctions,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { prtgApiRequest, prtgApiRequestAllItems } from './GenericFunctions';
import type { AlarmState, ObjectFilters } from './helpers';
import {
  buildObjectFilter,
  diffAlarms,
  filterByName,
  simplifySensor,
  STATUS_OPTIONS,
} from './helpers';

interface TriggerStaticData extends IDataObject {
  configKey?: string;
  alarmState?: AlarmState;
}

export class PrtgTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'PRTG Trigger',
    name: 'prtgTrigger',
    icon: { light: 'file:prtg.svg', dark: 'file:prtg.dark.svg' },
    group: ['trigger'],
    version: 1,
    subtitle: '={{"On " + $parameter["events"].join(", ")}}',
    description: 'Starts the workflow when PRTG sensors go into or out of an alarm state',
    defaults: {
      name: 'PRTG Trigger',
    },
    polling: true,
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: 'prtgApi',
        required: true,
      },
    ],
    properties: [
      {
        displayName: 'Trigger On',
        name: 'events',
        type: 'multiOptions',
        required: true,
        options: [
          {
            name: 'New Alarm',
            value: 'alarm',
            description: 'A sensor enters one of the watched statuses or changes between them',
          },
          {
            name: 'Alarm Cleared',
            value: 'cleared',
            description:
              'A sensor leaves the watched statuses (recovered, acknowledged, paused, or deleted)',
          },
        ],
        default: ['alarm'],
      },
      {
        displayName: 'Watched Statuses',
        name: 'statuses',
        type: 'multiOptions',
        required: true,
        options: STATUS_OPTIONS,
        default: ['down', 'partialdown'],
        description: 'Sensor statuses that count as an alarm',
      },
      {
        displayName: 'Filters',
        name: 'filters',
        type: 'collection',
        placeholder: 'Add Filter',
        default: {},
        options: [
          {
            displayName: 'Custom Filter',
            name: 'custom',
            type: 'string',
            default: '',
            placeholder: 'e.g. priority > 3',
            description:
              'Additional filter expression in PRTG API v2 syntax, combined with the other filters using "and"',
          },
          {
            displayName: 'Name Contains',
            name: 'name',
            type: 'string',
            default: '',
            description: 'Only watch sensors whose name contains this text',
          },
          {
            displayName: 'Parent ID',
            name: 'parentId',
            type: 'string',
            default: '',
            description: 'Only watch sensors that are direct children of this device',
          },
          {
            displayName: 'Tag',
            name: 'tag',
            type: 'string',
            default: '',
            description: 'Only watch sensors that have this tag',
          },
        ],
      },
    ],
  };

  async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
    const events = this.getNodeParameter('events', []) as string[];
    const statuses = this.getNodeParameter('statuses', []) as string[];
    const filters = this.getNodeParameter('filters', {}) as ObjectFilters;

    if (!statuses.length) {
      throw new NodeOperationError(this.getNode(), 'Select at least one watched status');
    }

    const filter = buildObjectFilter({ ...filters, status: statuses });
    const sensors = filterByName(
      await prtgApiRequestAllItems.call(this, '/experimental/sensors', { filter }),
      filters.name,
    );

    // Manual executions show the current alarms so the user gets sample data to map.
    if (this.getMode() === 'manual') {
      if (!sensors.length) return null;
      return [
        this.helpers.returnJsonArray(
          sensors.map((sensor) => ({
            event: 'alarm',
            previousStatus: null,
            ...simplifySensor(sensor),
          })),
        ),
      ];
    }

    const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
    // A changed configuration invalidates the stored state, so the next poll sets a new baseline.
    const configKey = JSON.stringify([filter, filters.name ?? '']);
    const previous = staticData.configKey === configKey ? staticData.alarmState : undefined;
    const { newAlarms, cleared, state } = diffAlarms(previous ?? {}, sensors);
    staticData.configKey = configKey;
    staticData.alarmState = state;

    // The first poll only records the current alarms, so activating the workflow
    // does not fire for alarms that already existed.
    if (!previous) return null;

    const results: IDataObject[] = [];

    if (events.includes('alarm')) {
      for (const { sensor, previousStatus } of newAlarms) {
        results.push({ event: 'alarm', previousStatus, ...simplifySensor(sensor) });
      }
    }

    if (events.includes('cleared')) {
      for (const { id, previousStatus } of cleared) {
        results.push({
          event: 'cleared',
          previousStatus,
          ...(await getClearedSensor.call(this, id)),
        });
      }
    }

    return results.length ? [this.helpers.returnJsonArray(results)] : null;
  }
}

/** Loads a sensor that left the alarm state; a 404 means it was deleted (status `null`). */
async function getClearedSensor(this: IPollFunctions, id: string) {
  try {
    const sensor = (await prtgApiRequest.call(
      this,
      'GET',
      `/sensors/${encodeURIComponent(id)}`,
    )) as IDataObject;
    return simplifySensor(sensor);
  } catch (error) {
    if (error instanceof NodeApiError && String(error.httpCode) === '404') {
      return { id, status: null };
    }
    return { id, error: (error as Error).message };
  }
}
