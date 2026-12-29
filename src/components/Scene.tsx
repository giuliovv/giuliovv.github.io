import { useState } from 'react';
import { Canvas, type CanvasProps } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { detectQuality } from '../game/quality';
import { Driver } from './world/Driver';
import { Atmosphere } from './world/Atmosphere';
import { Ground } from './world/Ground';
import { Gates } from './world/Gates';
import { Car } from './world/Car';
import { Particles } from './world/Particles';
import { Skyline } from './world/Skyline';
import { Effects } from './world/Effects';

/** `?webgl` forces the WebGL 2 backend, to test what older browsers get. */
const createRenderer = (async (props: ConstructorParameters<typeof THREE.WebGPURenderer>[0]) => {
    const renderer = new THREE.WebGPURenderer({
        ...props,
        antialias: true,
        forceWebGL: new URLSearchParams(window.location.search).has('webgl'),
    });
    await renderer.init();
    return renderer;
}) as unknown as CanvasProps['gl'];

export function Scene() {
    const [quality] = useState(detectQuality);

    return (
        <div className="w-full h-screen bg-black touch-none">
            <Canvas
                gl={createRenderer}
                dpr={quality.maxDpr}
                camera={{ position: [0, 3, -9], fov: 62, near: 0.1, far: 600 }}
            >
                <Driver quality={quality} />
                <Atmosphere />
                <Ground quality={quality} />
                <Skyline />
                <Gates />
                <Car />
                <Particles quality={quality} />
                <Effects quality={quality} />
            </Canvas>
        </div>
    );
}
