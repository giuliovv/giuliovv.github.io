import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { float, pass, screenUV, smoothstep, uniform, vec2, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import { drive } from '../../game/drive';
import type { Quality } from '../../game/quality';

/** Bloom, a speed-dependent lens fringe and a vignette. Takes over rendering. */
export function Effects({ quality }: { quality: Quality }) {
    const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
    const scene = useThree((state) => state.scene) as THREE.Scene;
    const camera = useThree((state) => state.camera) as THREE.Camera;
    const setDpr = useThree((state) => state.setDpr);
    const timing = useRef({ frames: 0, seconds: 0, dpr: quality.maxDpr });

    const { pipeline, fringe } = useMemo(() => {
        const scenePass = pass(scene, camera);
        const colour = scenePass.getTextureNode();
        let output = colour.add(bloom(colour, quality.low ? 0.3 : 0.38, 0.35, 0.85));

        const fringe = uniform(0);
        if (!quality.low && !quality.reducedMotion) {
            output = chromaticAberration(output, fringe, vec2(0.5)) as unknown as typeof output;
        }

        const vignette = smoothstep(0.35, 0.95, screenUV.distance(vec2(0.5))).mul(0.7).oneMinus();
        const pipeline = new THREE.RenderPipeline(renderer);
        pipeline.outputNode = vec4(output.rgb.mul(vignette), float(1));
        return { pipeline, fringe };
    }, [renderer, scene, camera, quality]);

    useEffect(() => () => pipeline.dispose(), [pipeline]);

    useFrame((_, delta) => {
        fringe.value = Math.abs(drive.speed) ** 2 * 0.15;
        pipeline.render();

        // Lower the resolution if the device cannot hold roughly 40 fps.
        const t = timing.current;
        if (delta < 0.25) {
            t.frames += 1;
            t.seconds += delta;
        }
        if (t.frames === 120) {
            if (t.seconds / t.frames > 1 / 40 && t.dpr > 0.75) {
                t.dpr = Math.max(0.75, t.dpr - 0.25);
                setDpr(t.dpr);
            }
            t.frames = 0;
            t.seconds = 0;
        }
    }, 1);

    return null;
}
