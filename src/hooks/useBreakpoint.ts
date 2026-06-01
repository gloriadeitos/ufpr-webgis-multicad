import { useState, useEffect } from 'react';

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

const getBreakpoint = (): Breakpoint => {
    if (typeof window === 'undefined') return 'desktop';
    if (window.innerWidth < 768) return 'mobile';
    if (window.innerWidth < 1024) return 'tablet';
    return 'desktop';
};

/**
 * Returns the current breakpoint and convenience booleans.
 * - mobile  : < 768px  (iPhone)
 * - tablet  : 768–1023px (iPad)
 * - desktop : ≥ 1024px
 */
export const useBreakpoint = () => {
    const [bp, setBp] = useState<Breakpoint>(getBreakpoint);

    useEffect(() => {
        const handler = () => setBp(getBreakpoint());
        window.addEventListener('resize', handler);
        return () => window.removeEventListener('resize', handler);
    }, []);

    return {
        bp,
        isMobile: bp === 'mobile',
        isTablet: bp === 'tablet',
        isDesktop: bp === 'desktop',
    };
};
