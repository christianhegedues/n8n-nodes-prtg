import type {
  IDataObject,
  IExecuteFunctions,
  IHttpRequestMethods,
  IHttpRequestOptions,
  ILoadOptionsFunctions,
  IN8nHttpFullResponse,
  INodeListSearchResult,
  IPollFunctions,
  JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { filterByName, stripTrailingSlash } from './helpers';

type PrtgContext = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

interface RequestOptions {
  body?: IDataObject;
  qs?: IDataObject;
  returnFullResponse?: boolean;
}

/** The API maximum, so most lists fit in one request and cannot shift between pages. */
const PAGE_SIZE = 3000;

export async function prtgApiRequest(
  this: PrtgContext,
  method: IHttpRequestMethods,
  endpoint: string,
  { body, qs, returnFullResponse = false }: RequestOptions = {},
): Promise<unknown> {
  const credentials = await this.getCredentials('prtgApi');

  const options: IHttpRequestOptions = {
    method,
    url: `${stripTrailingSlash(credentials.url as string)}/api/v2${endpoint}`,
    json: true,
    skipSslCertificateValidation: credentials.ignoreSslIssues as boolean,
    returnFullResponse,
  };
  if (body) options.body = body;
  if (qs) options.qs = qs;

  try {
    return await this.helpers.httpRequestWithAuthentication.call(this, 'prtgApi', options);
  } catch (error) {
    throw new NodeApiError(this.getNode(), error as JsonObject);
  }
}

export async function prtgApiRequestAllItems(
  this: PrtgContext,
  endpoint: string,
  qs: IDataObject = {},
  limit?: number,
): Promise<IDataObject[]> {
  const results: IDataObject[] = [];
  let offset = 0;

  while (true) {
    const pageSize = limit ? Math.min(PAGE_SIZE, limit - results.length) : PAGE_SIZE;
    const page = (await prtgApiRequest.call(this, 'GET', endpoint, {
      qs: { ...qs, limit: pageSize, offset },
    })) as IDataObject[];

    results.push(...page);
    if (page.length < pageSize || (limit && results.length >= limit)) break;
    offset += page.length;
  }

  return results;
}

/** Runs an action endpoint (pause, resume, scan, acknowledge) that answers with 204 on success. */
export async function prtgApiAction(
  this: IExecuteFunctions,
  endpoint: string,
  itemIndex: number,
  body?: IDataObject,
): Promise<void> {
  const response = (await prtgApiRequest.call(this, 'POST', endpoint, {
    body,
    returnFullResponse: true,
  })) as IN8nHttpFullResponse;

  if (response.statusCode === 202) {
    const waitFor = response.headers['wait-for'] as string | undefined;
    throw new NodeOperationError(
      this.getNode(),
      `The object was created recently and is not available yet. Try again in ${waitFor ?? 'a few seconds'}.`,
      { itemIndex },
    );
  }
}

const SEARCH_PAGE_SIZE = 100;

function toSearchResult(object: IDataObject) {
  const parent = object.parent as IDataObject | undefined;
  return {
    name: parent?.name ? `${object.name} (${parent.name})` : String(object.name),
    value: String(object.id),
  };
}

async function searchObjects(
  this: ILoadOptionsFunctions,
  endpoint: string,
  filter?: string,
  paginationToken?: string,
): Promise<INodeListSearchResult> {
  // PRTG cannot filter names by substring, so a search loads all objects and filters locally.
  if (filter) {
    const objects = filterByName(await prtgApiRequestAllItems.call(this, endpoint), filter);
    return { results: objects.map(toSearchResult) };
  }

  const offset = paginationToken ? Number(paginationToken) : 0;
  const objects = (await prtgApiRequest.call(this, 'GET', endpoint, {
    qs: { limit: SEARCH_PAGE_SIZE, offset },
  })) as IDataObject[];

  return {
    results: objects.map(toSearchResult),
    paginationToken:
      objects.length === SEARCH_PAGE_SIZE ? String(offset + SEARCH_PAGE_SIZE) : undefined,
  };
}

export async function searchSensors(
  this: ILoadOptionsFunctions,
  filter?: string,
  paginationToken?: string,
): Promise<INodeListSearchResult> {
  return await searchObjects.call(this, '/experimental/sensors', filter, paginationToken);
}

export async function searchDevices(
  this: ILoadOptionsFunctions,
  filter?: string,
  paginationToken?: string,
): Promise<INodeListSearchResult> {
  return await searchObjects.call(this, '/experimental/devices', filter, paginationToken);
}
