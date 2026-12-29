import { create } from 'zustand';

interface GameState {
    activeStopIndex: number | null;
    setActiveStopIndex: (index: number | null) => void;
}

export const useStore = create<GameState>((set) => ({
    activeStopIndex: null,
    setActiveStopIndex: (index) => set({ activeStopIndex: index }),
}));
