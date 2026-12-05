import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
  deviceProperties,
  resourceProperty,
  sensorProperties,
  statusSummaryProperties,
} from './descriptions';
import {
  prtgApiAction,
  prtgApiRequest,
  prtgApiRequestAllItems,
  searchDevices,
  searchSensors,
} from './GenericFunctions';
import type { ObjectFilters } from './helpers';
import {
  buildObjectFilter,
  filterByName,
  simplifyChannelMeasurement,
  simplifyDevice,
  simplifySensor,
} from './helpers';

const LIST_ENDPOINTS: Record<string, string> = {
  sensor: '/experimental/sensors',
  device: '/experimental/devices',
};

const SIMPLIFIERS: Record<string, (object: IDataObject) => IDataObject> = {
  sensor: simplifySensor,
  device: simplifyDevice,
};

export class Prtg implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'PRTG',
    name: 'prtg',
    icon: { light: 'file:prtg.svg', dark: 'file:prtg.dark.svg' },
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Read and control sensors and devices in PRTG Network Monitor (API v2)',
    defaults: {
      name: 'PRTG',
    },
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: 'prtgApi',
        required: true,
      },
    ],
    properties: [
      resourceProperty,
      ...sensorProperties,
      ...deviceProperties,
      ...statusSummaryProperties,
    ],
  };

  methods = {
    listSearch: {
      searchSensors,
      searchDevices,
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        const responseData = await executeOperation.call(this, resource, operation, i);

        returnData.push(
          ...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(responseData), {
            itemData: { item: i },
          }),
        );
      } catch (error) {
        if (this.continueOnFail()) {
          returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
          continue;
        }
        // Wrapping a NodeApiError returns it unchanged, keeping the HTTP status and details.
        if (error instanceof NodeApiError) {
          error.context.itemIndex = i;
          throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
        }
        throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
      }
    }

    return [returnData];
  }
}

async function executeOperation(
  this: IExecuteFunctions,
  resource: string,
  operation: string,
  i: number,
): Promise<IDataObject | IDataObject[]> {
  if (resource === 'statusSummary') {
    const objectId = (this.getNodeParameter('objectId', i, '') as string).trim();
    const endpoint = objectId
      ? `/sensor-status-summary/${encodeURIComponent(objectId)}`
      : '/sensor-status-summary';
    return (await prtgApiRequest.call(this, 'GET', endpoint)) as IDataObject;
  }

  if (resource !== 'sensor' && resource !== 'device') {
    throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, {
      itemIndex: i,
    });
  }

  const simplifier = SIMPLIFIERS[resource];

  if (operation === 'getAll') {
    const returnAll = this.getNodeParameter('returnAll', i) as boolean;
    const limit = returnAll ? undefined : (this.getNodeParameter('limit', i) as number);
    const filters = this.getNodeParameter('filters', i, {}) as ObjectFilters;
    const filter = buildObjectFilter(filters);
    // The name filter runs locally, so the limit can only be applied afterwards.
    const objects = filterByName(
      await prtgApiRequestAllItems.call(
        this,
        LIST_ENDPOINTS[resource],
        filter ? { filter } : {},
        filters.name ? undefined : limit,
      ),
      filters.name,
    ).slice(0, limit);
    const simplify = this.getNodeParameter('simplify', i) as boolean;
    return simplify ? objects.map(simplifier) : objects;
  }

  const id = encodeURIComponent(
    this.getNodeParameter(`${resource}Id`, i, '', { extractValue: true }) as string,
  );
  const basePath = `/${resource}s/${id}`;

  switch (operation) {
    case 'get': {
      const object = (await prtgApiRequest.call(this, 'GET', basePath)) as IDataObject;
      const simplify = this.getNodeParameter('simplify', i) as boolean;
      return simplify ? simplifier(object) : object;
    }
    case 'getChannelData': {
      const measurements = await prtgApiRequestAllItems.call(this, `${basePath}/data`);
      const simplify = this.getNodeParameter('simplify', i) as boolean;
      return simplify ? measurements.map(simplifyChannelMeasurement) : measurements;
    }
    case 'acknowledge':
    case 'pause': {
      const durationMinutes = this.getNodeParameter('durationMinutes', i, 0) as number;
      const message = this.getNodeParameter('message', i, '') as string;
      const body: IDataObject = { duration: durationMinutes * 60 };
      if (message) body.message = message;
      await prtgApiAction.call(this, `${basePath}/${operation}`, i, body);
      return { success: true, id: decodeURIComponent(id), operation };
    }
    case 'resume':
    case 'scan': {
      await prtgApiAction.call(this, `${basePath}/${operation}`, i);
      return { success: true, id: decodeURIComponent(id), operation };
    }
    default:
      throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, {
        itemIndex: i,
      });
  }
}
