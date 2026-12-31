import { create } from "zustand";

type AuthStatus = 
    | 'loading'
    | 'authenticated'
    | 'unauthenticated';

type User = {
    id: number;
    email: string;
};

type AuthState = {
    // State
    status: AuthStatus;
    accessToken: string | null;
    user: User | null;

    // Actions
    setAuth: (accessToken: string, user: User) => void;
    setAccessToken: (accessToken: string) => void;
    setStatus: (status: AuthState) => void;
    clearAuth: () => void; 
};

export const useAuthStore = create<AuthState>((set) => ({
    // Initial State
    status: 'loading',
    accessToken: null,
    user: null,

    // Actions
    setAuth: (accessToken, user) => 
        set({
            status: 'authenticated',
            accessToken,
            user,
        }),
    setAccessToken: (accessToken) =>
            set({ accessToken }),

    setStatus: (status) => 
        set({ status }),

    clearAuth: () => 
        set({
            status: 'unauthenticated',
            accessToken: null,
            user: null
        }),
}));