import type {
  IAuthenticateGeneric,
  Icon,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

export class PrtgApi implements ICredentialType {
  name = 'prtgApi';

  displayName = 'PRTG API';

  icon: Icon = { light: 'file:../nodes/Prtg/prtg.svg', dark: 'file:../nodes/Prtg/prtg.dark.svg' };

  documentationUrl = 'https://www.paessler.com/manuals/prtg/api_keys';

  properties: INodeProperties[] = [
    {
      displayName: 'Server URL',
      name: 'url',
      type: 'string',
      default: '',
      required: true,
      placeholder: 'https://prtg.example.com:1616',
      description:
        'Base URL of the PRTG application server that serves API v2 (default port 1616 for HTTPS, 1615 for HTTP), without the /api/v2 path',
    },
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description:
        'API key with token type "Scripting", created in PRTG under Account Settings > My Account > API Keys',
    },
    {
      displayName: 'Ignore SSL Issues (Insecure)',
      name: 'ignoreSslIssues',
      type: 'boolean',
      default: false,
      description:
        'Whether to connect even if SSL certificate validation fails, e.g. for self-signed certificates',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '=Bearer {{$credentials.apiKey}}',
      },
    },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.url.replace(/\\/+$/, "")}}/api/v2',
      url: '/version',
      method: 'GET',
      skipSslCertificateValidation: '={{$credentials.ignoreSslIssues}}',
    },
  };
}
