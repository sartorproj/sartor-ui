import { describe, expect, test } from 'bun:test';
import { fitProfileYaml, tailoringErrors, tailoringYaml, type FitProfileInput, type TailoringInput } from './generatorYaml';

const profile: FitProfileInput = { name: 'example', namespace: 'apps', strategy: 'percentile', displayName: '', description: '', parameters: '{}' };
const tailoring: TailoringInput = {
  name: 'example-api',
  namespace: 'apps',
  targetKind: 'Deployment',
  targetName: 'example-api',
  fitProfileName: 'balanced',
  fitProfileNamespace: 'apps',
  profileMode: 'recommend',
  minConfidence: '80',
  repository: 'https://github.com/example/platform.git',
  filePath: 'apps/example-api.yaml',
  writeBackType: 'raw',
  helmValuePath: '',
  analysisWindow: '168h',
  paused: false,
};
const spec = (patch: Partial<TailoringInput>) => (Bun.YAML.parse(tailoringYaml({ ...tailoring, ...patch })) as { spec: Record<string, unknown> }).spec;

describe('fitProfileYaml', () => {
  test('keeps quotes, line breaks and nested parameters', () => {
    const parameters = { method: 'fft', steps: [1, 2], nested: { list: ['a: b'], on: true } };
    const yaml = fitProfileYaml({ ...profile, displayName: 'Say "steady"', description: 'Buffers: 10%\nfor quiet workloads', parameters: JSON.stringify(parameters) });
    expect(Bun.YAML.parse(yaml)).toMatchObject({ spec: { displayName: 'Say "steady"', description: 'Buffers: 10%\nfor quiet workloads', parameters } });
  });

  test('says what is missing', () => {
    expect(fitProfileYaml({ ...profile, name: ' ' })).toStartWith('# Please fill in');
    expect(fitProfileYaml({ ...profile, parameters: '{' })).toStartWith('# Invalid JSON');
  });
});

describe('tailoringYaml', () => {
  test('leaves out fields older servers do not know', () => {
    expect(tailoringYaml(tailoring)).toBe(`apiVersion: autoscaling.sartorproj.io/v1alpha1
kind: Tailoring
metadata:
  name: example-api
  namespace: apps
spec:
  target:
    kind: Deployment
    name: example-api
  fitProfileRef:
    name: balanced
  writeBack:
    repository: https://github.com/example/platform.git
    path: apps/example-api.yaml
    type: raw
  analysisWindow: 168h
  paused: false
`);
  });

  test('automatic profile mode, with the confidence only when it is not the default', () => {
    expect(spec({ profileMode: 'auto' })).toMatchObject({ fitProfileMode: 'auto' });
    expect(spec({ profileMode: 'auto' })).not.toHaveProperty('fitProfileMinConfidence');
    expect(spec({ profileMode: 'auto', minConfidence: '' })).not.toHaveProperty('fitProfileMinConfidence');
    expect(spec({ profileMode: 'auto', minConfidence: '0' })).toHaveProperty('fitProfileMinConfidence', 0);
  });

  test('names of digits and paths with YAML characters stay strings', () => {
    expect(spec({ targetName: '456', filePath: 'apps/a: b #1.yaml' })).toMatchObject({ target: { name: '456' }, writeBack: { path: 'apps/a: b #1.yaml' } });
  });

  test('an empty analysis window leaves the default to Sartor', () => {
    expect(spec({ analysisWindow: '' })).not.toHaveProperty('analysisWindow');
  });

  test('refuses values Sartor cannot use', () => {
    for (const analysisWindow of ['7d', '0h', '-5h', '168']) {
      expect(tailoringErrors({ ...tailoring, analysisWindow })).toHaveProperty('analysisWindow');
      expect(tailoringYaml({ ...tailoring, analysisWindow })).toStartWith('# Please correct');
    }
    for (const minConfidence of ['140', '72.6', '-1']) {
      expect(tailoringErrors({ ...tailoring, profileMode: 'auto', minConfidence })).toHaveProperty('minConfidence');
      expect(tailoringErrors({ ...tailoring, minConfidence })).toEqual({});
    }
    expect(tailoringErrors({ ...tailoring, analysisWindow: '1h30m' })).toEqual({});
  });
});
