import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverFile } from './deliver';
import { planDelivery, type FileSpec } from './plan';

const json: FileSpec = { name: 'coachboard-playbook.json', type: 'application/json' };
const csv: FileSpec = { name: 'coachboard-results.csv', type: 'text/csv' };
const accepts =
  (...types: string[]) =>
  (file: FileSpec) =>
    types.includes(file.type);

describe('planDelivery', () => {
  it('shares the JSON file when the browser accepts it', () => {
    expect(planDelivery(json, accepts('application/json'))).toEqual([
      { kind: 'share', file: json },
      { kind: 'download', file: json },
    ]);
  });

  it('shares the same content as .txt when .json is refused (Chrome on Android)', () => {
    expect(planDelivery(json, accepts('text/plain'))[0]).toEqual({
      kind: 'share',
      file: { name: 'coachboard-playbook.txt', type: 'text/plain' },
    });
  });

  it('downloads when every type is refused or sharing is not supported', () => {
    expect(planDelivery(json, accepts())).toEqual([{ kind: 'download', file: json }]);
    expect(planDelivery(json, null)).toEqual([{ kind: 'download', file: json }]);
    // Only JSON falls back to text: a CSV is a CSV.
    expect(planDelivery(csv, accepts('text/plain'))).toEqual([{ kind: 'download', file: csv }]);
  });
});

describe('deliverFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubShare(types: string[], share: (data: ShareData) => Promise<void>) {
    const shared: File[] = [];
    vi.stubGlobal('navigator', {
      ...navigator,
      canShare: (data: ShareData) => types.includes(data.files![0]!.type),
      share: (data: ShareData) => {
        shared.push(data.files![0]!);
        return share(data);
      },
    });
    return shared;
  }

  it('shares as .txt with the same content when .json is refused', async () => {
    const shared = stubShare(['text/plain'], () => Promise.resolve());
    expect(await deliverFile(json.name, '{"a":1}')).toBe('shared');
    expect(shared[0]!.name).toBe('coachboard-playbook.txt');
    expect(await shared[0]!.text()).toBe('{"a":1}');
  });

  it('reports a cancelled share sheet without downloading', async () => {
    stubShare(['application/json'], () =>
      Promise.reject(new DOMException('cancelled', 'AbortError')),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    expect(await deliverFile(json.name, '{}')).toBe('cancelled');
    expect(click).not.toHaveBeenCalled();
  });

  it('downloads when nothing can be shared', async () => {
    stubShare([], () => Promise.resolve());
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(await deliverFile(csv.name, 'a,b', csv.type)).toBe('downloaded');
    expect(click).toHaveBeenCalledOnce();
  });
});
