import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import type { SelectFieldOption } from './select-field';

// Radix picks its layout-effect hook when it is first imported, so the DOM must exist before that,
// and no other test file may have imported it first: run with `bun run test` (bun test --isolate).
GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const { SelectField } = await import('./select-field');

const WINDOWS = [
  { value: '1h', label: '1 hour' },
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
] as const;

let root: Root | undefined;
let host: HTMLElement | undefined;

function Harness<T extends string | number>({ initial, options, onChange }: { initial: T; options: ReadonlyArray<SelectFieldOption<T>>; onChange?: (v: T) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <SelectField
      label="Window"
      value={value}
      options={options}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

async function render(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

const trigger = () => document.querySelector<HTMLElement>('[role="combobox"]')!;
const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]');
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const focused = () => document.activeElement?.textContent;

// Radix moves focus back to the trigger in a timeout after closing.
const settle = () => new Promise((r) => setTimeout(r, 5));

async function key(target: Element, k: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    await settle();
  });
}

async function pointer(target: Element, type: string, at: number) {
  await act(async () => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: at, clientY: at }));
    await settle();
  });
}

const triggerFocused = () => document.activeElement === trigger();

async function waitFor(check: () => boolean, ms = 500) {
  for (const start = Date.now(); !check() && Date.now() - start < ms; ) await act(settle);
  return check();
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
});

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

describe('SelectField', () => {
  test('a labelled combobox that shows the selected option', async () => {
    await render(<Harness initial="7d" options={WINDOWS} />);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    const label = document.getElementById(trigger().getAttribute('aria-labelledby')!);
    expect(label?.textContent).toBe('Window');
    expect(trigger().textContent).toBe('7 days');
    expect(listbox()).toBeNull();
  });

  test('ArrowDown opens the list on the selected option; arrows move and Enter selects', async () => {
    const onChange = mock();
    await render(<Harness initial="7d" options={WINDOWS} onChange={onChange} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(options().map((o) => o.textContent)).toEqual(['1 hour', '24 hours', '7 days', '30 days']);
    expect(options()[2].getAttribute('aria-selected')).toBe('true');
    expect(focused()).toBe('7 days');
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toBe('30 days');
    await key(document.activeElement!, 'Enter');
    expect(onChange).toHaveBeenCalledWith('30d');
    expect(listbox()).toBeNull();
    expect(trigger().textContent).toBe('30 days');
    expect(await waitFor(triggerFocused)).toBe(true);
  });

  test.each(['Enter', ' ', 'ArrowUp'])('%p on the trigger opens the list', async (k) => {
    await render(<Harness initial="24h" options={WINDOWS} />);
    trigger().focus();
    await key(trigger(), k);
    expect(listbox()).not.toBeNull();
    expect(focused()).toBe('24 hours');
  });

  test('Home and End jump to the ends; arrows stop at them', async () => {
    await render(<Harness initial="24h" options={WINDOWS} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, 'End');
    expect(focused()).toBe('30 days');
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toBe('30 days');
    await key(document.activeElement!, 'Home');
    expect(focused()).toBe('1 hour');
    await key(document.activeElement!, 'ArrowUp');
    expect(focused()).toBe('1 hour');
  });

  test('typing jumps to the first matching option', async () => {
    await render(<Harness initial="1h" options={WINDOWS} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, '3');
    expect(focused()).toBe('30 days');
  });

  test('Escape closes without changing the value and returns focus', async () => {
    const onChange = mock();
    await render(<Harness initial="7d" options={WINDOWS} onChange={onChange} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, 'ArrowUp');
    await key(document.activeElement!, 'Escape');
    expect(listbox()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger().textContent).toBe('7 days');
    expect(await waitFor(triggerFocused)).toBe(true);
  });

  test('Space selects the focused option', async () => {
    const onChange = mock();
    await render(<Harness initial="7d" options={WINDOWS} onChange={onChange} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, 'Home');
    await key(document.activeElement!, ' ');
    expect(onChange).toHaveBeenCalledWith('1h');
    expect(trigger().textContent).toBe('1 hour');
  });

  test('a mouse click opens the list and picks an option', async () => {
    const onChange = mock();
    await render(<Harness initial="7d" options={WINDOWS} onChange={onChange} />);
    await pointer(trigger(), 'pointerdown', 0);
    await pointer(trigger(), 'pointerup', 0);
    expect(listbox()).not.toBeNull();
    await pointer(options()[1], 'pointerdown', 40);
    await pointer(options()[1], 'pointerup', 40);
    expect(onChange).toHaveBeenCalledWith('24h');
    expect(listbox()).toBeNull();
  });

  test('numbers and empty strings round-trip as values', async () => {
    const numbers = mock();
    await render(<Harness initial={50} options={[25, 50, 100]} onChange={numbers} />);
    expect(trigger().textContent).toBe('50');
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, 'ArrowDown');
    await key(document.activeElement!, 'Enter');
    expect(numbers).toHaveBeenCalledWith(100);
    await act(async () => root!.unmount());

    const names = mock();
    await render(<Harness initial="app" options={['app', '']} onChange={names} />);
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toBe('(unnamed)');
    await key(document.activeElement!, 'Enter');
    expect(names).toHaveBeenCalledWith('');
    expect(trigger().textContent).toBe('(unnamed)');
  });

  test('a value outside the options shows the placeholder', async () => {
    await render(<SelectField label="Window" value="90d" options={WINDOWS.map((w) => w.value)} placeholder="Pick a window" onChange={() => {}} />);
    expect(trigger().textContent).toBe('Pick a window');
  });
});
