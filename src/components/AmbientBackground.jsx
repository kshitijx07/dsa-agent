import React, { useEffect } from 'react';
import { acquirePointerParallax } from '../utils/pointerParallax';
import { acquireScrollParallax } from '../utils/scrollParallax';

/**
 * The soft, slowly moving colour field behind the whole app. Glass surfaces blur whatever is behind
 * them, so this layer is what makes them look like glass. Decoration only: it takes no clicks and is
 * hidden from screen readers. Each layer moves a different amount with the pointer (--tilt-x/y) and
 * with page scroll (--scroll-y), using transform only (see .ambient-* in index.css).
 */
export default function AmbientBackground() {
  useEffect(() => {
    const releasePointer = acquirePointerParallax();
    const releaseScroll = acquireScrollParallax();
    return () => {
      releasePointer();
      releaseScroll();
    };
  }, []);

  return (
    <div className="ambient" aria-hidden="true">
      <div className="ambient-layer ambient-grid" />
      <div className="ambient-layer ambient-a" />
      <div className="ambient-layer ambient-b" />
      <div className="ambient-layer ambient-c" />
    </div>
  );
}
