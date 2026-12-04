import type { INodeProperties } from 'n8n-workflow';

import { STATUS_OPTIONS } from './helpers';

type ObjectResource = 'sensor' | 'device';

function show(resource: string, operations: string[]) {
  return { show: { resource: [resource], operation: operations } };
}

function objectLocator(
  resource: ObjectResource,
  operations: string[],
  searchListMethod: string,
): INodeProperties {
  const label = resource === 'sensor' ? 'Sensor' : 'Device';
  return {
    displayName: label,
    name: `${resource}Id`,
    type: 'resourceLocator',
    default: { mode: 'list', value: '' },
    required: true,
    description: `The ${resource} to operate on`,
    displayOptions: show(resource, operations),
    modes: [
      {
        displayName: 'From List',
        name: 'list',
        type: 'list',
        placeholder: `Select a ${resource}...`,
        typeOptions: { searchListMethod, searchable: true },
      },
      {
        displayName: 'ID',
        name: 'id',
        type: 'string',
        placeholder: 'e.g. 2001',
        validation: [
          {
            type: 'regex',
            properties: { regex: '^[0-9.]+$', errorMessage: 'Not a valid PRTG object ID' },
          },
        ],
      },
    ],
  };
}

function getManyFields(resource: ObjectResource): INodeProperties[] {
  const plural = resource === 'sensor' ? 'sensors' : 'devices';
  return [
    {
      displayName: 'Return All',
      name: 'returnAll',
      type: 'boolean',
      default: false,
      description: 'Whether to return all results or only up to a given limit',
      displayOptions: show(resource, ['getAll']),
    },
    {
      displayName: 'Limit',
      name: 'limit',
      type: 'number',
      default: 50,
      typeOptions: { minValue: 1 },
      description: 'Max number of results to return',
      displayOptions: { show: { resource: [resource], operation: ['getAll'], returnAll: [false] } },
    },
    {
      displayName: 'Filters',
      name: 'filters',
      type: 'collection',
      placeholder: 'Add Filter',
      default: {},
      displayOptions: show(resource, ['getAll']),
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
          description: `Only return ${plural} whose name contains this text`,
        },
        {
          displayName: 'Parent ID',
          name: 'parentId',
          type: 'string',
          default: '',
          description: `Only return ${plural} that are direct children of this object`,
        },
        {
          displayName: 'Status',
          name: 'status',
          type: 'multiOptions',
          options: STATUS_OPTIONS,
          default: [],
          description: `Only return ${plural} with one of these statuses`,
        },
        {
          displayName: 'Tag',
          name: 'tag',
          type: 'string',
          default: '',
          description: `Only return ${plural} that have this tag`,
        },
      ],
    },
  ];
}

function simplifyField(resource: string, operations: string[]): INodeProperties {
  return {
    displayName: 'Simplify',
    name: 'simplify',
    type: 'boolean',
    default: true,
    description: 'Whether to return a simplified version of the response instead of the raw data',
    displayOptions: show(resource, operations),
  };
}

function actionFields(
  resource: ObjectResource,
  operation: 'acknowledge' | 'pause',
): INodeProperties[] {
  const noun = operation === 'acknowledge' ? 'acknowledgement' : 'pause';
  return [
    {
      displayName: 'Duration (Minutes)',
      name: 'durationMinutes',
      type: 'number',
      default: 0,
      typeOptions: { minValue: 0 },
      description: `How long the ${noun} lasts. Use 0 for an indefinite ${noun}.`,
      displayOptions: show(resource, [operation]),
    },
    {
      displayName: 'Message',
      name: 'message',
      type: 'string',
      default: '',
      placeholder:
        operation === 'acknowledge' ? 'e.g. Investigating the outage' : 'e.g. Planned maintenance',
      description: `Message that PRTG shows on the ${resource} during the ${noun}`,
      displayOptions: show(resource, [operation]),
    },
  ];
}

export const resourceProperty: INodeProperties = {
  displayName: 'Resource',
  name: 'resource',
  type: 'options',
  noDataExpression: true,
  options: [
    { name: 'Device', value: 'device' },
    { name: 'Sensor', value: 'sensor' },
    { name: 'Sensor Status Summary', value: 'statusSummary' },
  ],
  default: 'sensor',
};

export const sensorProperties: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['sensor'] } },
    options: [
      {
        name: 'Acknowledge Alarm',
        value: 'acknowledge',
        description: 'Acknowledge the alarm of a sensor',
        action: 'Acknowledge a sensor alarm',
      },
      { name: 'Get', value: 'get', description: 'Get a sensor', action: 'Get a sensor' },
      {
        name: 'Get Channel Data',
        value: 'getChannelData',
        description: 'Get the latest values of all channels of a sensor',
        action: 'Get channel data of a sensor',
      },
      {
        name: 'Get Many',
        value: 'getAll',
        description: 'Get many sensors',
        action: 'Get many sensors',
      },
      { name: 'Pause', value: 'pause', description: 'Pause a sensor', action: 'Pause a sensor' },
      {
        name: 'Resume',
        value: 'resume',
        description: 'Resume a paused sensor',
        action: 'Resume a sensor',
      },
      {
        name: 'Scan Now',
        value: 'scan',
        description: 'Trigger an immediate scan of a sensor',
        action: 'Scan a sensor now',
      },
    ],
    default: 'get',
  },
  objectLocator(
    'sensor',
    ['acknowledge', 'get', 'getChannelData', 'pause', 'resume', 'scan'],
    'searchSensors',
  ),
  ...actionFields('sensor', 'acknowledge'),
  ...actionFields('sensor', 'pause'),
  ...getManyFields('sensor'),
  simplifyField('sensor', ['get', 'getAll', 'getChannelData']),
];

export const deviceProperties: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['device'] } },
    options: [
      { name: 'Get', value: 'get', description: 'Get a device', action: 'Get a device' },
      {
        name: 'Get Many',
        value: 'getAll',
        description: 'Get many devices',
        action: 'Get many devices',
      },
      {
        name: 'Pause',
        value: 'pause',
        description: 'Pause a device and all of its sensors',
        action: 'Pause a device',
      },
      {
        name: 'Resume',
        value: 'resume',
        description: 'Resume a paused device',
        action: 'Resume a device',
      },
      {
        name: 'Scan Now',
        value: 'scan',
        description: 'Trigger an immediate scan of all sensors of a device',
        action: 'Scan a device now',
      },
    ],
    default: 'get',
  },
  objectLocator('device', ['get', 'pause', 'resume', 'scan'], 'searchDevices'),
  ...actionFields('device', 'pause'),
  ...getManyFields('device'),
  simplifyField('device', ['get', 'getAll']),
];

export const statusSummaryProperties: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: ['statusSummary'] } },
    options: [
      {
        name: 'Get',
        value: 'get',
        description: 'Get the number of sensors per status',
        action: 'Get a sensor status summary',
      },
    ],
    default: 'get',
  },
  {
    displayName: 'Object ID',
    name: 'objectId',
    type: 'string',
    default: '',
    placeholder: 'e.g. 40',
    description:
      'ID of a probe, group, or device to summarize. Leave empty to summarize all sensors.',
    displayOptions: { show: { resource: ['statusSummary'], operation: ['get'] } },
  },
];
