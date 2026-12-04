const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildObjectFilter,
  buildStatusFilter,
  combineFilters,
  diffAlarms,
  filterByName,
  quote,
  simplifyChannelMeasurement,
  simplifySensor,
} = require('../dist/nodes/Prtg/helpers');

describe('filters', () => {
  it('quotes text values, removes double quotes and escapes backslashes', () => {
    assert.equal(quote('Core "Health"'), '"Core Health"');
    assert.equal(quote('C:\\'), '"C:\\\\"');
  });

  it('builds a status filter with unquoted enum tokens', () => {
    assert.equal(buildStatusFilter(['down', 'warning']), 'status = down or status = warning');
    assert.equal(buildStatusFilter([]), undefined);
  });

  it('does not wrap a single expression', () => {
    assert.equal(combineFilters([undefined, ' name = "a" ', '']), 'name = "a"');
  });

  it('combines the server-side filters with "and" and leaves the name out', () => {
    assert.equal(
      buildObjectFilter({
        status: ['down', 'partialdown'],
        name: 'Ping',
        parentId: '40',
        tag: 'web',
        custom: 'priority > 3',
      }),
      '(status = down or status = partialdown) and (parentid = "40") and ' +
        '(basic.tags contains "web") and (priority > 3)',
    );
  });

  it('filters names by substring, ignoring case', () => {
    const objects = [{ name: 'Systemzustand' }, { name: 'Ping v2' }, { name: 'Serverzustand' }];
    assert.deepEqual(filterByName(objects, 'ZUSTAND'), [
      { name: 'Systemzustand' },
      { name: 'Serverzustand' },
    ]);
    assert.equal(filterByName(objects, ' ').length, 3);
    assert.equal(filterByName(objects).length, 3);
  });

  it('returns undefined without filters', () => {
    assert.equal(buildObjectFilter({}), undefined);
  });
});

describe('simplify', () => {
  it('flattens a sensor from the API v2 response', () => {
    const sensor = {
      id: '1003',
      name: 'Probe Health',
      status: 'DOWN',
      message: 'Timeout',
      status_since: '2026-10-08T05:53:43Z',
      lastup: '2026-10-08T09:12:43Z',
      lastdown: '2026-10-08T05:53:12Z',
      kind: 'probestate',
      kind_name: 'Probe Health',
      basic: { priority: '5', tags: ['probehealthsensor'] },
      parent: { id: '40', name: 'Probe Device', type: 'REFERENCED_DEVICE' },
    };
    assert.deepEqual(simplifySensor(sensor), {
      id: '1003',
      name: 'Probe Health',
      status: 'DOWN',
      message: 'Timeout',
      statusSince: '2026-10-08T05:53:43Z',
      lastUp: '2026-10-08T09:12:43Z',
      lastDown: '2026-10-08T05:53:12Z',
      kind: 'Probe Health',
      priority: '5',
      tags: ['probehealthsensor'],
      parentId: '40',
      parentName: 'Probe Device',
    });
  });

  it('flattens a channel measurement', () => {
    const measurement = {
      channel: { id: '1002.0', name: 'Health' },
      last_measurement: { timestamp: '2026-10-08T09:12:38Z', value: 100, display_value: 100 },
      unit: { display_unit: '%' },
    };
    assert.deepEqual(simplifyChannelMeasurement(measurement), {
      channelId: '1002.0',
      channelName: 'Health',
      value: 100,
      unit: '%',
      rawValue: 100,
      timestamp: '2026-10-08T09:12:38Z',
    });
  });
});

describe('diffAlarms', () => {
  it('reports new alarms, status changes and cleared sensors', () => {
    const previous = { 1: 'WARNING', 2: 'DOWN', 3: 'DOWN' };
    const current = [
      { id: '1', status: 'DOWN' },
      { id: '2', status: 'DOWN' },
      { id: '4', status: 'DOWN_PARTIAL' },
    ];

    const { newAlarms, cleared, state } = diffAlarms(previous, current);

    assert.deepEqual(
      newAlarms.map(({ sensor, previousStatus }) => [sensor.id, previousStatus]),
      [
        ['1', 'WARNING'],
        ['4', null],
      ],
    );
    assert.deepEqual(cleared, [{ id: '3', previousStatus: 'DOWN' }]);
    assert.deepEqual(state, { 1: 'DOWN', 2: 'DOWN', 4: 'DOWN_PARTIAL' });
  });

  it('treats every sensor as new when there is no previous state', () => {
    const { newAlarms, cleared } = diffAlarms({}, [{ id: '7', status: 'DOWN' }]);
    assert.equal(newAlarms.length, 1);
    assert.equal(cleared.length, 0);
  });
});
