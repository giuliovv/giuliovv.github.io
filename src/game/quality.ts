export interface Quality {
    low: boolean;
    reducedMotion: boolean;
    maxDpr: number;
    sparks: number;
    motes: number;
}

/** Picks an effects tier once, from what the device says about itself. */
export function detectQuality(): Quality {
    const low =
        window.matchMedia('(pointer: coarse)').matches ||
        window.innerWidth < 768 ||
        (navigator.hardwareConcurrency ?? 8) <= 4;

    return {
        low,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        maxDpr: Math.min(window.devicePixelRatio, low ? 1.25 : 1.75),
        sparks: low ? 1200 : 6000,
        motes: low ? 600 : 2500,
    };
}
