import type { CSSProperties } from 'react';

/** System font stack — resolves to SF Pro on Apple, Segoe on Windows */
export const sf = "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif";

/** Monospace stack for coordinate/value display */
export const mono = "'SF Mono','Fira Mono',monospace";

/** Shared glass-morphism card styles */
export const glassCard: CSSProperties = {
    background: 'rgba(255,255,255,0.97)',
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    border: '1px solid rgba(0,0,0,0.08)',
    boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
};
