import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { createInput, drive, stepDrive } from '../../game/drive';
import type { Quality } from '../../game/quality';
import { stops } from '../../data/stops';
import { useStore } from '../../store';

const stopPositions = stops.map((stop) => new THREE.Vector3(...stop.position));
const desired = new THREE.Vector3();
const lookAt = new THREE.Vector3();

/** Reads input, moves the car along the track and runs the chase camera. */
export function Driver({ quality }: { quality: Quality }) {
    const input = useRef<ReturnType<typeof createInput> | null>(null);
    const view = useRef({ started: false, shift: 0, look: new THREE.Vector3() });

    useEffect(() => {
        input.current = createInput();
        return () => input.current?.dispose();
    }, []);

    useFrame((state, delta) => {
        const dt = Math.min(delta, 1 / 20);
        stepDrive(dt, input.current?.throttle() ?? 0);

        const camera = state.camera as THREE.PerspectiveCamera;
        const { width, height } = state.size;
        const portrait = height > width;
        const rush = quality.reducedMotion ? 0 : Math.abs(drive.speed);

        desired
            .copy(drive.position)
            .addScaledVector(drive.forward, -(portrait ? 11 : 8.5) + rush * 1.2);
        desired.y += portrait ? 4.2 : 3 - rush * 0.7;
        lookAt.copy(drive.position).addScaledVector(drive.forward, 5);
        lookAt.y += 0.9;

        const v = view.current;
        const follow = v.started ? 1 - Math.exp(-4 * dt) : 1;
        v.started = true;
        camera.position.lerp(desired, follow);
        v.look.lerp(lookAt, follow);
        camera.lookAt(v.look);

        const active = stopPositions.findIndex((p) => p.distanceTo(drive.position) < 5);
        const index = active === -1 ? null : active;
        if (index !== useStore.getState().activeStopIndex) useStore.getState().setActiveStopIndex(index);

        // Slide the picture left while the card is open so it does not hide the car.
        const shiftTarget = index !== null && width >= 768 ? width * 0.17 : 0;
        v.shift += (shiftTarget - v.shift) * (1 - Math.exp(-5 * dt));
        camera.fov = (portrait ? 74 : 60) + rush * 18;
        camera.setViewOffset(width, height, v.shift, 0, width, height);
    }, -1);

    return null;
}
