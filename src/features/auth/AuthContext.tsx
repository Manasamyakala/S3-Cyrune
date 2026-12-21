import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AppRole, OrgMembership, Profile } from '@/lib/types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: AppRole[];
  memberships: OrgMembership[];
  loading: boolean;
  isAdmin: boolean;
  isPM: boolean;
  isCompany: boolean;
  isWorker: boolean;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [memberships, setMemberships] = useState<OrgMembership[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAccountData = async (userId: string) => {
    const [profileRes, rolesRes, membershipRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('platform_roles').select('role').eq('user_id', userId).eq('status', 'active'),
      supabase
        .from('org_memberships')
        .select('id, org_id, user_id, role, status, organizations(*)')
        .eq('user_id', userId)
        .eq('status', 'active'),
    ]);

    if (profileRes.data) setProfile(profileRes.data as Profile);
    const activeRoles = (rolesRes.data ?? []).map((r) => r.role as AppRole);
    setRoles(activeRoles);
    setMemberships((membershipRes.data ?? []) as unknown as OrgMembership[]);
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadAccountData(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      if (newSession?.user) {
        await loadAccountData(newSession.user.id);
      } else {
        setProfile(null);
        setRoles([]);
        setMemberships([]);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const refreshAccount = async () => {
    if (session?.user && isSupabaseConfigured) {
      await loadAccountData(session.user.id);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setRoles([]);
    setMemberships([]);
  };

  const isAdmin = roles.some((r) => r.startsWith('admin_'));
  const isPM = roles.includes('pm') || isAdmin;
  const isCompany = roles.includes('company') || memberships.length > 0 || isAdmin;
  const isWorker = roles.includes('worker') || roles.length === 0;

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        roles,
        memberships,
        loading,
        isAdmin,
        isPM,
        isCompany,
        isWorker,
        refreshAccount,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
