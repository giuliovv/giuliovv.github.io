import * as THREE from 'three/webgpu';
import { stops } from '../data/stops';

export const ROAD_HALF_WIDTH = 4;

export const curve = new THREE.CatmullRomCurve3(
    stops.map((stop) => new THREE.Vector3(...stop.position)),
    true,
    'catmullrom',
    0.5,
);

export const trackLength = curve.getLength();

/** Progress per second while a key or a touch is held. */
const THROTTLE = 0.0625;

/**
 * Per-frame driving state. It is mutated in place and deliberately kept out of
 * React, so that driving never re-renders the component tree.
 */
export const drive = {
    target: 0,
    progress: 0,
    /** -1..1, fraction of full-throttle speed (negative in reverse). */
    speed: 0,
    /** Distance travelled along the track, in world units. */
    distance: 0,
    position: curve.getPointAt(0),
    forward: curve.getTangentAt(0),
};

const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

export function stepDrive(dt: number, throttle: number) {
    if (throttle !== 0) drive.target = clamp01(drive.target + throttle * THROTTLE * dt);

    const previous = drive.progress;
    drive.progress += (drive.target - drive.progress) * (1 - Math.exp(-2 * dt));

    const travelled = (drive.progress - previous) * trackLength;
    drive.distance += travelled;
    const speed = THREE.MathUtils.clamp(travelled / Math.max(dt, 1e-4) / (THROTTLE * trackLength), -1, 1);
    drive.speed += (speed - drive.speed) * (1 - Math.exp(-6 * dt));

    curve.getPointAt(drive.progress, drive.position);
    curve.getTangentAt(drive.progress, drive.forward);
}

/** Wires up wheel, keyboard and touch input. */
export function createInput() {
    const keys = new Set<string>();
    const touches = new Map<number, number>();

    const onWheel = (e: WheelEvent) => {
        drive.target = clamp01(drive.target + e.deltaY * 0.0001);
    };
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onTouchStart = (e: TouchEvent) => {
        // Touches on the card and its buttons must not drive the car.
        if ((e.target as Element | null)?.closest?.('[data-ui]')) return;
        for (const t of Array.from(e.changedTouches)) {
            touches.set(t.identifier, t.clientX < window.innerWidth / 2 ? -1 : 1);
        }
    };
    const onTouchEnd = (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) touches.delete(t.identifier);
    };
    const release = () => {
        keys.clear();
        touches.clear();
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    window.addEventListener('blur', release);

    return {
        throttle() {
            const forward = keys.has('KeyW') || keys.has('ArrowUp') || [...touches.values()].includes(1);
            const back = keys.has('KeyS') || keys.has('ArrowDown') || [...touches.values()].includes(-1);
            return Number(forward) - Number(back);
        },
        dispose() {
            window.removeEventListener('wheel', onWheel);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchEnd);
            window.removeEventListener('blur', release);
        },
    };
}
