import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const value = {
    user,
    login: (name) => setUser({ name }),
    logout: () => setUser(null),
  };
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function UserMenu() {
  const { user, login, logout } = useAuth();
  return user ? (
    <div>
      <span>Signed in as {user.name}</span>
      <button onClick={logout}>Log out</button>
    </div>
  ) : (
    <button onClick={() => login('Ann')}>Log in as Ann</button>
  );
}
