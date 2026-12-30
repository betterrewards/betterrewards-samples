import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";

// Stands in for your own login. All the referral needs from it is the user's id, and optionally when
// the account was created.
export type User = { id: string; createdAt: string };

type Session = {
  /** Undefined while the stored session is read, null when signed out. */
  user: User | null | undefined;
  signIn: () => void;
  signOut: () => void;
};

const STORAGE_KEY = "br-sample-user";
const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs <SessionProvider>");
  return session;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((stored) => setUser(stored ? (JSON.parse(stored) as User) : null))
      .catch(() => setUser(null));
  }, []);

  /** Each sign-in makes a new account, with a random id nobody can guess. */
  function signIn() {
    const next = { id: randomUuid(), createdAt: new Date().toISOString() };
    setUser(next);
    void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next));
  }

  function signOut() {
    setUser(null);
    void SecureStore.deleteItemAsync(STORAGE_KEY);
  }

  return (
    <SessionContext.Provider value={{ user, signIn, signOut }}>{children}</SessionContext.Provider>
  );
}

function randomUuid(): string {
  try {
    const cryptoObject = globalThis.crypto as Crypto | undefined;
    if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
      return cryptoObject.randomUUID();
    }
  } catch {
    // Some Hermes builds expose crypto.randomUUID but throw when called.
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
