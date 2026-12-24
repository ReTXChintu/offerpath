import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  return children;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function UserMenu() {
  return <button>Log in as Ann</button>;
}
