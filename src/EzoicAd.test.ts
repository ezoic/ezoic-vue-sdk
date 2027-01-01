import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';
import { defineComponent, h, nextTick, ref, type Component } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { isAdIdClaimed, resetAdBatchState } from './adBatch';
import { EzoicAd } from './EzoicAd';
import { EzoicPlugin } from './plugin';
import { placeholderDomId } from './placeholder';
import type { EzoicCmdFn } from './global';

let showAds: Mock;
let destroyPlaceholders: Mock;

beforeEach(() => {
  document.head.innerHTML = '';
  resetAdBatchState();
  showAds = vi.fn();
  destroyPlaceholders = vi.fn();
  // Simulate a post-init ezstandalone: the queue runs callbacks immediately.
  window.ezstandalone = {
    cmd: { push: (fn: EzoicCmdFn) => fn() },
    showAds,
    destroyPlaceholders,
  };
});

afterEach(() => {
  document.head.innerHTML = '';
  delete window.ezstandalone;
  vi.restoreAllMocks();
});

function mountWithPlugin(
  component: Component,
  props?: Record<string, unknown>,
): ReturnType<typeof mount> {
  return mount(component, {
    props,
    global: { plugins: [EzoicPlugin] },
  });
}

describe('<EzoicAd>', () => {
  it('renders a bare placeholder div and requests the ad once', async () => {
    const wrapper = mountWithPlugin(EzoicAd, { id: 101 });

    const el = wrapper.element as HTMLElement;
    expect(el.tagName).toBe('DIV');
    expect(el.id).toBe(placeholderDomId(101));
    // Bare: no styling or extra attributes on the placeholder div.
    expect(el.getAttribute('class')).toBeNull();
    expect(el.getAttribute('style')).toBeNull();

    await flushPromises();
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(101);

    wrapper.unmount();
  });

  it('batches ads mounting in the same tick into one showAds call', async () => {
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { id: 101 }),
            h(EzoicAd, { id: 102, required: true }),
            h(EzoicAd, { id: 103, sizes: ['728x90'] }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);

    const placeholders = wrapper.findAll('[id^="ezoic-pub-ad-placeholder-"]');
    expect(placeholders).toHaveLength(3);
    for (const id of [101, 102, 103]) {
      expect(wrapper.html()).toContain(`id="${placeholderDomId(id)}"`);
    }

    await flushPromises();
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(
      101,
      { id: 102, required: true },
      { id: 103, sizes: ['728x90'] },
    );

    wrapper.unmount();
  });

  it('destroys the placeholder on unmount', async () => {
    const wrapper = mountWithPlugin(EzoicAd, { id: 101 });
    await flushPromises();

    wrapper.unmount();
    await flushPromises();

    expect(destroyPlaceholders).toHaveBeenCalledWith(101);
  });

  it('warns and skips a duplicate placeholder id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Both carry sizes so the only warning is the duplicate one.
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { id: 101, sizes: ['300x250'] }),
            h(EzoicAd, { id: 101, sizes: ['300x250'] }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('duplicate');
    // Only the first mount registered, so exactly one id reaches showAds.
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({ id: 101, sizes: ['300x250'] });

    wrapper.unmount();
  });

  it('warns and renders nothing for an invalid id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { id: 1000 });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('invalid');
    expect(wrapper.find('[id^="ezoic-pub-ad-placeholder-"]').exists()).toBe(
      false,
    );

    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('keeps the placeholder div bare even when class and style are passed', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      id: 101,
      class: 'my-wrapper',
      style: 'color: red',
    });

    const el = wrapper.element as HTMLElement;
    expect(el.id).toBe(placeholderDomId(101));
    expect(el.getAttribute('class')).toBeNull();
    expect(el.getAttribute('style')).toBeNull();

    await flushPromises();
    wrapper.unmount();
  });

  it('warns and renders nothing when neither id nor location is given', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('nonempty `sizes`');
    expect(wrapper.find('div').exists()).toBe(false);

    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('warns and renders nothing when both id and location are given', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, {
      id: 101,
      location: 'under_first_paragraph',
      sizes: ['300x250'],
    });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('not both');
    expect(wrapper.find('div').exists()).toBe(false);

    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});

describe('<EzoicAd> — required/sizes contract', () => {
  it('does not make a numeric id required', async () => {
    const wrapper = mountWithPlugin(EzoicAd, { id: 101, sizes: ['728x90'] });
    await flushPromises();

    // Numeric ids keep `required` defaulting to false: no `required` key.
    expect(showAds).toHaveBeenCalledWith({ id: 101, sizes: ['728x90'] });

    wrapper.unmount();
  });

  it('warns in dev mode for a location shown without sizes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { location: 'mid_content' });
    await flushPromises();

    const sizesWarn = warn.mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('sizes'),
    );
    expect(sizesWarn).toBeDefined();
    expect(showAds).toHaveBeenCalledWith({ id: 911, required: true });

    wrapper.unmount();
  });

  it('does not warn about missing sizes for a numeric id (dashboard sizing)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { id: 101 });
    await flushPromises();

    const sizesWarn = warn.mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('sizes'),
    );
    expect(sizesWarn).toBeUndefined();
    expect(showAds).toHaveBeenCalledWith(101);

    wrapper.unmount();
  });

  it('suppresses the missing-sizes warning in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { location: 'mid_content' });
    await flushPromises();

    const sizesWarn = warn.mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('sizes'),
    );
    expect(sizesWarn).toBeUndefined();
    expect(showAds).toHaveBeenCalledWith({ id: 911, required: true });

    wrapper.unmount();
    vi.unstubAllEnvs();
  });

  it('a duplicate numeric id warns about the duplicate but not about sizes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [h(EzoicAd, { id: 101 }), h(EzoicAd, { id: 101 })]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    const messages = warn.mock.calls.map((call) => String(call[0]));
    // Numeric ids are dashboard-configured, so no missing-sizes warning fires.
    expect(messages.filter((m) => m.includes('sizes'))).toHaveLength(0);
    // The loser still emits the duplicate warning.
    expect(messages.filter((m) => m.includes('duplicate'))).toHaveLength(1);
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(101);

    wrapper.unmount();
  });
});

describe('<EzoicAd location> — static fallback (bundle not loaded)', () => {
  it('resolves a location to its reserved id and requests it once', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'under_first_paragraph',
    });

    await flushPromises();

    const el = wrapper.element as HTMLElement;
    expect(el.tagName).toBe('DIV');
    expect(el.id).toBe(placeholderDomId(909));
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({ id: 909, required: true });

    wrapper.unmount();
    await flushPromises();
    expect(destroyPlaceholders).toHaveBeenCalledWith(909);
  });

  it('batches distinct locations into a single showAds call', async () => {
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { location: 'top_of_page' }),
            h(EzoicAd, { location: 'under_first_paragraph' }),
            h(EzoicAd, { location: 'mid_content' }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    for (const id of [900, 909, 911]) {
      expect(wrapper.html()).toContain(`id="${placeholderDomId(id)}"`);
    }
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(
      { id: 900, required: true },
      { id: 909, required: true },
      { id: 911, required: true },
    );

    wrapper.unmount();
  });

  it('reassigns a repeated location to a distinct in-content id', async () => {
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { location: 'under_first_paragraph' }),
            h(EzoicAd, { location: 'under_first_paragraph' }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    // First gets the precise id (909); the second is reassigned to 915.
    expect(wrapper.html()).toContain(`id="${placeholderDomId(909)}"`);
    expect(wrapper.html()).toContain(`id="${placeholderDomId(915)}"`);
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(
      { id: 909, required: true },
      { id: 915, required: true },
    );

    wrapper.unmount();
  });

  it('warns on an unknown location but still resolves a generic slot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Pass sizes so the ONLY warning is the unknown-location one.
    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'footer_banner',
      sizes: ['300x250'],
    });
    await flushPromises();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('unknown location');
    expect((wrapper.element as HTMLElement).id).toBe(placeholderDomId(915));
    expect(showAds).toHaveBeenCalledWith({
      id: 915,
      required: true,
      sizes: ['300x250'],
    });

    wrapper.unmount();
  });

  it('passes required and sizes options through for a location', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'mid_content',
      required: true,
      sizes: ['728x90'],
    });
    await flushPromises();

    expect(showAds).toHaveBeenCalledWith({
      id: 911,
      required: true,
      sizes: ['728x90'],
    });

    wrapper.unmount();
  });

  it('defaults required to true for a location placement', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'mid_content',
      sizes: ['728x90'],
    });
    await flushPromises();

    expect(showAds).toHaveBeenCalledWith({
      id: 911,
      required: true,
      sizes: ['728x90'],
    });

    wrapper.unmount();
  });

  it('lets `:required="false"` opt a location out of required', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'mid_content',
      required: false,
      sizes: ['728x90'],
    });
    await flushPromises();

    // Explicit `false` (not `undefined`) means no `required` key is emitted.
    expect(showAds).toHaveBeenCalledWith({ id: 911, sizes: ['728x90'] });

    wrapper.unmount();
  });
});

describe('<EzoicAd location> — bundle-loaded resolver', () => {
  it('uses GetGeneratedIdAsync when the bundle exposes it', async () => {
    const getId = vi.fn(() => Promise.resolve(942));
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: getId,
    };

    const wrapper = mountWithPlugin(EzoicAd, { location: 'mid_content' });
    await flushPromises();

    expect(getId).toHaveBeenCalledWith('mid_content');
    expect((wrapper.element as HTMLElement).id).toBe(placeholderDomId(942));
    expect(showAds).toHaveBeenCalledWith({ id: 942, required: true });

    wrapper.unmount();
    await flushPromises();
    expect(destroyPlaceholders).toHaveBeenCalledWith(942);
  });

  it('accepts a numeric-string id from the resolver', async () => {
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () => Promise.resolve('1000'),
    };

    const wrapper = mountWithPlugin(EzoicAd, { location: 'mid_content' });
    await flushPromises();

    expect((wrapper.element as HTMLElement).id).toBe(
      'ezoic-pub-ad-placeholder-1000',
    );
    expect(showAds).toHaveBeenCalledWith({ id: 1000, required: true });

    wrapper.unmount();
  });

  it('falls back to the static map when the resolver returns an unusable id', async () => {
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () => Promise.resolve(Number.NaN),
    };

    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'under_first_paragraph',
    });
    await flushPromises();

    expect((wrapper.element as HTMLElement).id).toBe(placeholderDomId(909));
    expect(showAds).toHaveBeenCalledWith({ id: 909, required: true });

    wrapper.unmount();
  });

  it('falls back to the static map when the resolver rejects', async () => {
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () => Promise.reject(new Error('no placement svc')),
    };

    const wrapper = mountWithPlugin(EzoicAd, { location: 'top_of_page' });
    await flushPromises();

    expect((wrapper.element as HTMLElement).id).toBe(placeholderDomId(900));
    expect(showAds).toHaveBeenCalledWith({ id: 900, required: true });

    wrapper.unmount();
  });

  it('does not request or leak an id when unmounted before the resolver settles', async () => {
    let settle!: (v: number) => void;
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () =>
        new Promise<number>((resolve) => {
          settle = resolve;
        }),
    };

    const wrapper = mountWithPlugin(EzoicAd, { location: 'mid_content' });
    // Unmount (e.g. an SPA route change) before the async resolver settles.
    wrapper.unmount();
    settle(911);
    await flushPromises();

    // The late callback must not claim the id or request/tear down an ad.
    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(911)).toBe(false);
  });

  it('honors `required` flipped after mount but before the async resolve', async () => {
    let settle!: (v: number) => void;
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () =>
        new Promise<number>((resolve) => {
          settle = resolve;
        }),
    };

    const wrapper = mountWithPlugin(EzoicAd, {
      location: 'mid_content',
      sizes: ['728x90'],
    });
    // Parent opts the location out of `required` while the id is still
    // resolving. `required` is read live at claim time, so the opt-out wins;
    // a stale setup-time snapshot would have sent `required: true`.
    await wrapper.setProps({ required: false });
    settle(911);
    await flushPromises();

    expect(showAds).toHaveBeenCalledWith({ id: 911, sizes: ['728x90'] });

    wrapper.unmount();
  });

  it('re-resolves concurrent async duplicates to distinct ids', async () => {
    // The bundle hands both concurrent mounts the same id; the SDK must split
    // them so neither location placeholder is dropped.
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () => Promise.resolve(911),
    };

    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { location: 'mid_content' }),
            h(EzoicAd, { location: 'mid_content' }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    // First takes the resolver's 911; the second re-resolves to the next free
    // in-content slot (915) instead of colliding and disappearing.
    expect(wrapper.html()).toContain(`id="${placeholderDomId(911)}"`);
    expect(wrapper.html()).toContain(`id="${placeholderDomId(915)}"`);
    const requested = showAds.mock.calls.flat();
    expect(requested).toContainEqual({ id: 911, required: true });
    expect(requested).toContainEqual({ id: 915, required: true });

    wrapper.unmount();
  });
});

describe('<EzoicAd sizes> — sizes-only placement', () => {
  it('resolves to a generic in-content slot, required by default, without warnings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    await flushPromises();

    const el = wrapper.element as HTMLElement;
    expect(el.id).toBe(placeholderDomId(915));
    expect(el.getAttribute('class')).toBeNull();
    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({
      id: 915,
      required: true,
      sizes: ['300x250'],
    });
    expect(warn).not.toHaveBeenCalled();

    wrapper.unmount();
    await flushPromises();
    expect(destroyPlaceholders).toHaveBeenCalledWith(915);
    expect(isAdIdClaimed(915)).toBe(false);
  });

  it('honors explicit `required` true and false', async () => {
    const on = mountWithPlugin(EzoicAd, { sizes: ['728x90'], required: true });
    await flushPromises();
    expect(showAds).toHaveBeenLastCalledWith({
      id: 915,
      required: true,
      sizes: ['728x90'],
    });
    on.unmount();

    const off = mountWithPlugin(EzoicAd, {
      sizes: ['728x90'],
      required: false,
    });
    await flushPromises();
    // Explicit `false` (not `undefined`) means no `required` key is emitted.
    expect(showAds).toHaveBeenLastCalledWith({ id: 915, sizes: ['728x90'] });
    off.unmount();
  });

  it('gives several sizes-only ads distinct ids in one batched showAds call', async () => {
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { location: 'mid_content', sizes: ['728x90'] }),
            h(EzoicAd, { sizes: ['300x250'] }),
            h(EzoicAd, { sizes: ['320x50'], required: true }),
            h(EzoicAd, { id: 101 }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(
      { id: 911, required: true, sizes: ['728x90'] },
      { id: 915, required: true, sizes: ['300x250'] },
      { id: 916, required: true, sizes: ['320x50'] },
      101,
    );

    wrapper.unmount();
    await flushPromises();
    for (const id of [911, 915, 916, 101]) {
      expect(destroyPlaceholders).toHaveBeenCalledWith(id);
      expect(isAdIdClaimed(id)).toBe(false);
    }
  });

  it('reuses a freed generic slot after an earlier sizes-only ad unmounts', async () => {
    const first = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    await flushPromises();
    first.unmount();

    const second = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    await flushPromises();
    expect((second.element as HTMLElement).id).toBe(placeholderDomId(915));
    second.unmount();
  });

  it('warns and renders nothing for empty sizes with no id or location', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mountWithPlugin(EzoicAd, { sizes: [], required: true });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('nonempty `sizes`');
    expect(wrapper.find('div').exists()).toBe(false);

    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();
    wrapper.unmount();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
  });

  it('asks the loaded bundle for a generic id with an empty location name', async () => {
    const getId = vi.fn(() => Promise.resolve(915));
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: getId,
    };

    const wrapper = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    await flushPromises();

    expect(getId).toHaveBeenCalledWith('');
    expect((wrapper.element as HTMLElement).id).toBe(placeholderDomId(915));
    expect(showAds).toHaveBeenCalledWith({
      id: 915,
      required: true,
      sizes: ['300x250'],
    });

    wrapper.unmount();
    await flushPromises();
    expect(destroyPlaceholders).toHaveBeenCalledWith(915);
  });

  it('splits concurrent bundle-resolved sizes-only ads onto distinct ids', async () => {
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () => Promise.resolve(915),
    };

    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(EzoicAd, { sizes: ['300x250'] }),
            h(EzoicAd, { sizes: ['300x250'] }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    await flushPromises();

    const requested = showAds.mock.calls.flat();
    expect(requested).toContainEqual({
      id: 915,
      required: true,
      sizes: ['300x250'],
    });
    expect(requested).toContainEqual({
      id: 916,
      required: true,
      sizes: ['300x250'],
    });

    wrapper.unmount();
  });

  it('does not request or leak an id when unmounted before the bundle resolves', async () => {
    let settle!: (v: number) => void;
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () =>
        new Promise<number>((resolve) => {
          settle = resolve;
        }),
    };

    const wrapper = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    wrapper.unmount();
    settle(915);
    await flushPromises();

    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(915)).toBe(false);
  });
});

describe('<EzoicAd> unmount before showAds dispatch', () => {
  it('skips both showAds and destroyPlaceholders when unmounted before microtask flush', async () => {
    const wrapper = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    expect(isAdIdClaimed(910)).toBe(true);

    wrapper.unmount();
    expect(isAdIdClaimed(910)).toBe(false);

    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
  });

  it('batches only surviving ads into one showAds call when a sibling unmounts before flush', async () => {
    const first = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    const second = mountWithPlugin(EzoicAd, {
      id: 911,
      required: true,
      sizes: ['728x90'],
    });
    const third = mountWithPlugin(EzoicAd, {
      id: 912,
      required: true,
      sizes: ['336x280'],
    });

    first.unmount();
    await flushPromises();

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith(
      { id: 911, required: true, sizes: ['728x90'] },
      { id: 912, required: true, sizes: ['336x280'] },
    );
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(910)).toBe(false);
    expect(isAdIdClaimed(911)).toBe(true);
    expect(isAdIdClaimed(912)).toBe(true);

    second.unmount();
    third.unmount();
    expect(destroyPlaceholders).toHaveBeenCalledTimes(2);
    expect(destroyPlaceholders).toHaveBeenNthCalledWith(1, 911);
    expect(destroyPlaceholders).toHaveBeenNthCalledWith(2, 912);
  });

  it('keeps a same-tick same-id remount independent with its new sizes', async () => {
    const first = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['728x90'],
    });
    first.unmount();

    const second = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });

    await flushPromises();

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(910)).toBe(true);

    second.unmount();
    expect(destroyPlaceholders).toHaveBeenCalledTimes(1);
    expect(destroyPlaceholders).toHaveBeenCalledWith(910);
    expect(isAdIdClaimed(910)).toBe(false);
  });

  it('cancels location and sizes-only placements unmounted before flush', async () => {
    const locationWrapper = mountWithPlugin(EzoicAd, {
      location: 'under_first_paragraph',
      sizes: ['300x250'],
    });
    const sizesOnlyWrapper = mountWithPlugin(EzoicAd, {
      sizes: ['336x280'],
    });
    expect(isAdIdClaimed(909)).toBe(true);
    expect(isAdIdClaimed(915)).toBe(true);

    locationWrapper.unmount();
    sizesOnlyWrapper.unmount();
    await flushPromises();

    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(909)).toBe(false);
    expect(isAdIdClaimed(915)).toBe(false);
  });

  it('cancels async-resolved sizes-only placement unmounted after resolve but before flush', async () => {
    let settle!: (v: number) => void;
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      showAds,
      destroyPlaceholders,
      GetGeneratedIdAsync: () =>
        new Promise<number>((resolve) => {
          settle = resolve;
        }),
    };

    const queuedMicrotasks: Array<() => void> = [];
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((cb) => {
      queuedMicrotasks.push(cb);
    });

    const wrapper = mountWithPlugin(EzoicAd, { sizes: ['300x250'] });
    settle(915);
    await flushPromises();

    // The resolver chain has claimed 915 and scheduled the batch flush microtask,
    // which has not run yet.
    expect(isAdIdClaimed(915)).toBe(true);
    expect(queuedMicrotasks).toHaveLength(1);
    expect(showAds).not.toHaveBeenCalled();

    wrapper.unmount();
    while (queuedMicrotasks.length > 0) {
      queuedMicrotasks.shift()?.();
    }

    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(915)).toBe(false);
  });

  it('filters dead entries when a pre-init cmd queue drains after unmount', async () => {
    const queue: EzoicCmdFn[] = [];
    window.ezstandalone = {
      cmd: queue,
      showAds,
      destroyPlaceholders,
    };

    const showFirst = ref(true);
    const Parent = defineComponent({
      setup() {
        return () =>
          h('div', [
            showFirst.value
              ? h(EzoicAd, { id: 910, required: true, sizes: ['300x250'] })
              : null,
            h(EzoicAd, { id: 911, required: true, sizes: ['728x90'] }),
          ]);
      },
    });

    const wrapper = mountWithPlugin(Parent);
    // Flush the microtask so the combined batch enters the pre-init cmd array.
    await flushPromises();
    expect(showAds).not.toHaveBeenCalled();

    // Unmount 910 via reactive parent toggle while the batch is still queued.
    showFirst.value = false;
    await nextTick();
    expect(isAdIdClaimed(910)).toBe(false);
    expect(isAdIdClaimed(911)).toBe(true);

    // Simulate sa.min.js initializing and draining queued callbacks FIFO.
    while (queue.length > 0) {
      const fn = queue.shift();
      fn?.();
    }

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({
      id: 911,
      required: true,
      sizes: ['728x90'],
    });
    expect(destroyPlaceholders).not.toHaveBeenCalled();

    // Unmounting the shown survivor now destroys it on the queue.
    wrapper.unmount();
    while (queue.length > 0) {
      const fn = queue.shift();
      fn?.();
    }
    expect(destroyPlaceholders).toHaveBeenCalledTimes(1);
    expect(destroyPlaceholders).toHaveBeenCalledWith(911);
  });

  it('skips showAds entirely when all entries in a pre-init cmd batch unmount before drain', async () => {
    const queue: EzoicCmdFn[] = [];
    window.ezstandalone = {
      cmd: queue,
      showAds,
      destroyPlaceholders,
    };

    const wrapper = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    await flushPromises();

    wrapper.unmount();
    while (queue.length > 0) {
      const fn = queue.shift();
      fn?.();
    }

    expect(showAds).not.toHaveBeenCalled();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(910)).toBe(false);
  });

  it('keeps pre-init same-id remount independent when the earlier mount unmounts before drain', async () => {
    const queue: EzoicCmdFn[] = [];
    window.ezstandalone = {
      cmd: queue,
      showAds,
      destroyPlaceholders,
    };

    const first = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['728x90'],
    });
    await flushPromises();

    first.unmount();

    const second = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    await flushPromises();

    while (queue.length > 0) {
      const fn = queue.shift();
      fn?.();
    }

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(showAds).toHaveBeenCalledWith({
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    expect(destroyPlaceholders).not.toHaveBeenCalled();

    second.unmount();
    while (queue.length > 0) {
      const fn = queue.shift();
      fn?.();
    }
    expect(destroyPlaceholders).toHaveBeenCalledTimes(1);
    expect(destroyPlaceholders).toHaveBeenCalledWith(910);
  });

  it('still destroys the placeholder if showAds synchronously triggers unmount', async () => {
    showAds.mockImplementation(() => {
      wrapper.unmount();
    });

    const wrapper = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    await flushPromises();

    expect(showAds).toHaveBeenCalledTimes(1);
    expect(destroyPlaceholders).toHaveBeenCalledTimes(1);
    expect(destroyPlaceholders).toHaveBeenCalledWith(910);
    expect(isAdIdClaimed(910)).toBe(false);
  });

  it('skips destroyPlaceholders if ezstandalone has no showAds when the batch runs', async () => {
    window.ezstandalone = {
      cmd: { push: (fn: EzoicCmdFn) => fn() },
      destroyPlaceholders,
    };

    const wrapper = mountWithPlugin(EzoicAd, {
      id: 910,
      required: true,
      sizes: ['300x250'],
    });
    await flushPromises();

    wrapper.unmount();
    expect(destroyPlaceholders).not.toHaveBeenCalled();
    expect(isAdIdClaimed(910)).toBe(false);
  });
});
