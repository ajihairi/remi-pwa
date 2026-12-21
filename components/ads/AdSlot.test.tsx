import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { AdSlot } from './AdSlot';

const ORIGINAL_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const ORIGINAL_SLOT = process.env.NEXT_PUBLIC_ADSENSE_SLOT;

function resetEnv() {
  if (ORIGINAL_CLIENT === undefined) {
    delete process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
  } else {
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT = ORIGINAL_CLIENT;
  }
  if (ORIGINAL_SLOT === undefined) {
    delete process.env.NEXT_PUBLIC_ADSENSE_SLOT;
  } else {
    process.env.NEXT_PUBLIC_ADSENSE_SLOT = ORIGINAL_SLOT;
  }
}

afterEach(() => {
  cleanup();
  resetEnv();
  document
    .querySelectorAll('script[data-remi-adsense="true"]')
    .forEach((node) => node.remove());
  delete (window as { adsbygoogle?: unknown }).adsbygoogle;
});

describe('AdSlot', () => {
  it('renders nothing when NEXT_PUBLIC_ADSENSE_CLIENT is unset', () => {
    delete process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
    delete process.env.NEXT_PUBLIC_ADSENSE_SLOT;
    const { container } = render(<AdSlot slot="1234567890" />);
    expect(container).toBeEmptyDOMElement();
    expect(
      document.querySelector('script[data-remi-adsense="true"]'),
    ).toBeNull();
  });

  it('renders nothing and injects no loader when slot is empty even when client is set', () => {
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT = 'ca-pub-1234567890';
    delete process.env.NEXT_PUBLIC_ADSENSE_SLOT;
    const { container } = render(<AdSlot slot="   " />);
    expect(container).toBeEmptyDOMElement();
    expect(
      document.querySelector('script[data-remi-adsense="true"]'),
    ).toBeNull();
  });

  it('renders a reserved-height ad container with client and slot attributes when configured', () => {
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT = 'ca-pub-1234567890';
    delete process.env.NEXT_PUBLIC_ADSENSE_SLOT;
    const { container } = render(<AdSlot slot="9876543210" />);

    const ad = container.querySelector(
      '[data-ad-client="ca-pub-1234567890"][data-ad-slot="9876543210"]',
    );
    expect(ad).not.toBeNull();
    expect(ad?.tagName).toBe('INS');
    expect((ad as HTMLElement).style.minHeight).toBe('100px');

    const script = document.querySelector<HTMLScriptElement>(
      'script[data-remi-adsense="true"]',
    );
    expect(script).not.toBeNull();
    expect(script?.src).toContain('pagead2.googlesyndication.com');
    expect(script?.src).toContain('client=ca-pub-1234567890');
  });

  it('pushes once per ins element under StrictMode double effects', () => {
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT = 'ca-pub-1234567890';
    delete process.env.NEXT_PUBLIC_ADSENSE_SLOT;
    render(
      <StrictMode>
        <AdSlot slot="9876543210" />
      </StrictMode>,
    );

    expect(window.adsbygoogle).toHaveLength(1);
    expect(
      document.querySelectorAll('script[data-remi-adsense="true"]'),
    ).toHaveLength(1);
  });
});
