import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  Branch,
  ConnectionMode,
  Language,
  PosDatabase,
  PosMachine,
  PosUser,
} from '../types/pos';
import { buildDefaultScreenPermissions, createSeedDatabase } from '../data/seedData';

export interface ToastMessage {
  id: string;
  text: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export interface SessionState {
  userId: string;
  branchId: string;
  machineId: string;
  serverNo: string;
  connectionMode: ConnectionMode;
  language: Language;
  isLocked: boolean;
  // For Ctrl+R temporary supervisor override
  originalCashierUserId?: string;
}

interface PosContextValue {
  db: PosDatabase;
  loading: boolean;
  session: SessionState | null;
  currentUser: PosUser | null;
  currentBranch: Branch | null;
  currentMachine: PosMachine | null;
  language: Language;
  t: (ar: string, en: string) => string;
  activeScreenId: string;
  openScreenIds: string[];
  navigateTo: (screenId: string) => void;
  closeScreen: (screenId: string) => void;
  setLanguage: (lang: Language) => void;
  login: (params: {
    accountingUnit: string;
    userId: string;
    password: string;
    branchId: string;
    language: Language;
    serverNo: string;
    connectionMode: ConnectionMode;
  }) => { ok: boolean; error?: string };
  logout: () => void;
  lockScreen: () => void;
  unlockScreen: (password: string) => boolean;
  switchUserTemporarily: (userId: string, password: string) => { ok: boolean; error?: string };
  revertTemporaryUser: () => void;
  updateDb: (updater: (prev: PosDatabase) => PosDatabase) => Promise<void>;
  replaceDb: (nextDb: PosDatabase) => void;
  toasts: ToastMessage[];
  showToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  resumeInvoiceNo: string | null;
  setResumeInvoiceNo: (invNo: string | null) => void;
  customerDisplayOpen: boolean;
  setCustomerDisplayOpen: (open: boolean) => void;
  liveCartPreview: {
    invoiceNo: string;
    lines: Array<{ nameAr: string; nameEn: string; qty: number; unitPrice: number; lineTotalNet: number }>;
    netTotal: number;
    currencySymbol: string;
  } | null;
  setLiveCartPreview: (preview: PosContextValue['liveCartPreview']) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export const PosProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<PosDatabase>(() => createSeedDatabase());
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<SessionState | null>(null);
  const [activeScreenId, setActiveScreenId] = useState<string>('HOME');
  const [openScreenIds, setOpenScreenIds] = useState<string[]>(['HOME']);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [resumeInvoiceNo, setResumeInvoiceNo] = useState<string | null>(null);
  const [customerDisplayOpen, setCustomerDisplayOpen] = useState(false);
  const [liveCartPreview, setLiveCartPreview] = useState<PosContextValue['liveCartPreview']>(null);

  const showToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/db')
      .then((res) => res.json())
      .then((rawData: PosDatabase) => {
        if (!active) return;
        const seedItemsById = !rawData.inventoryAdjustments
          ? new Map(createSeedDatabase().items.map((it) => [it.id, it.reorderLevel]))
          : null;
        const data: PosDatabase = {
          ...rawData,
          creditReceipts: rawData.creditReceipts || [],
          inventoryAdjustments: rawData.inventoryAdjustments || [],
          items: (rawData.items || []).map((it) =>
            typeof it.reorderLevel === 'number'
              ? it
              : {
                  ...it,
                  reorderLevel: seedItemsById?.get(it.id) ?? 20,
                }
          ),
          users: (rawData.users || []).map((u) => {
            const role: 'admin' | 'cashier' | 'supervisor' =
              u.id === '1' ? 'admin' : u.userType === 'general' ? 'supervisor' : 'cashier';
            const defaults = buildDefaultScreenPermissions(role);
            const existingIds = new Set((u.screenPermissions || []).map((sp) => sp.screenId));
            const missing = defaults.filter((d) => !existingIds.has(d.screenId));
            return missing.length > 0
              ? { ...u, screenPermissions: [...(u.screenPermissions || []), ...missing] }
              : u;
          }),
        };
        setDb(data);
        setLoading(false);

        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          const defaultUser = data.users[0];
          if (defaultUser) {
            setSession({
              userId: defaultUser.id,
              branchId: defaultUser.branchId,
              machineId: defaultUser.machineId,
              serverNo: data.servers[0]?.serverNo || '1',
              connectionMode: 'main_server',
              language: 'ar',
              isLocked: false,
            });
            setActiveScreenId('POST001');
            setOpenScreenIds(['HOME', 'POST001']);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const language: Language = session?.language || 'ar';

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  const t = useCallback(
    (ar: string, en: string) => (language === 'ar' ? ar : en),
    [language]
  );

  const persistDb = useCallback(async (nextDb: PosDatabase) => {
    try {
      await fetch('/api/db', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextDb),
      });
    } catch {
      showToast(
        language === 'ar' ? 'تعذر حفظ البيانات على السيرفر' : 'Failed to persist data to server',
        'error'
      );
    }
  }, [language, showToast]);

  const updateDb = useCallback(
    async (updater: (prev: PosDatabase) => PosDatabase) => {
      setDb((prev) => {
        const next = updater(prev);
        void persistDb(next);
        return next;
      });
    },
    [persistDb]
  );

  const replaceDb = useCallback((nextDb: PosDatabase) => {
    setDb(nextDb);
  }, []);

  const navigateTo = useCallback((screenId: string) => {
    setOpenScreenIds((prev) => (prev.includes(screenId) ? prev : [...prev, screenId]));
    setActiveScreenId(screenId);
  }, []);

  const closeScreen = useCallback((screenId: string) => {
    if (screenId === 'HOME') return;
    setOpenScreenIds((prev) => {
      const next = prev.filter((id) => id !== screenId);
      if (activeScreenId === screenId) {
        setActiveScreenId(next[next.length - 1] || 'HOME');
      }
      return next;
    });
  }, [activeScreenId]);

  const login = useCallback(
    (params: {
      accountingUnit: string;
      userId: string;
      password: string;
      branchId: string;
      language: Language;
      serverNo: string;
      connectionMode: ConnectionMode;
    }): { ok: boolean; error?: string } => {
      if (!params.accountingUnit.trim() || params.accountingUnit.trim() !== db.accountingUnit) {
        return {
          ok: false,
          error:
            params.language === 'ar'
              ? `رقم الوحدة المحاسبية غير صحيح (الوحدة المعتمدة: ${db.accountingUnit})`
              : `Invalid accounting unit (Expected: ${db.accountingUnit})`,
        };
      }
      const user = db.users.find((u) => u.id === params.userId.trim());
      if (!user) {
        return {
          ok: false,
          error:
            params.language === 'ar'
              ? 'رقم المستخدم غير موجود، يرجى إدخال رقم مستخدم صحيح'
              : 'User ID not found',
        };
      }
      if (!user.isActive) {
        return {
          ok: false,
          error:
            params.language === 'ar' ? 'هذا المستخدم موقوف حالياً' : 'User account is inactive',
        };
      }
      if (user.password !== params.password) {
        return {
          ok: false,
          error:
            params.language === 'ar' ? 'كلمة السر غير صحيحة' : 'Incorrect password',
        };
      }
      const machine = db.machines.find((m) => m.id === user.machineId);
      if (!machine || !user.allowedMachineIds.includes(machine.id)) {
        return {
          ok: false,
          error:
            params.language === 'ar'
              ? 'المستخدم لا يملك صلاحية الدخول على نقطة البيع المرتبطة'
              : 'User does not have permission for assigned POS terminal',
        };
      }

      setSession({
        userId: user.id,
        branchId: params.branchId || user.branchId,
        machineId: user.machineId,
        serverNo: params.serverNo || '1',
        connectionMode: params.connectionMode,
        language: params.language,
        isLocked: false,
      });
      setActiveScreenId('HOME');
      setOpenScreenIds(['HOME']);
      return { ok: true };
    },
    [db]
  );

  const logout = useCallback(() => {
    setSession(null);
    setActiveScreenId('HOME');
    setOpenScreenIds(['HOME']);
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setSession((prev) => (prev ? { ...prev, language: lang } : prev));
  }, []);

  const lockScreen = useCallback(() => {
    setSession((prev) => (prev ? { ...prev, isLocked: true } : prev));
  }, []);

  const unlockScreen = useCallback(
    (password: string) => {
      if (!session) return false;
      const user = db.users.find((u) => u.id === session.userId);
      if (user && user.password === password) {
        setSession((prev) => (prev ? { ...prev, isLocked: false } : prev));
        return true;
      }
      return false;
    },
    [db.users, session]
  );

  const switchUserTemporarily = useCallback(
    (userId: string, password: string): { ok: boolean; error?: string } => {
      if (!session) return { ok: false, error: 'No session' };
      const target = db.users.find((u) => u.id === userId.trim());
      if (!target || target.password !== password) {
        return {
          ok: false,
          error: language === 'ar' ? 'بيانات المستخدم أو كلمة السر غير صحيحة' : 'Invalid credentials',
        };
      }
      setSession((prev) =>
        prev
          ? {
              ...prev,
              originalCashierUserId: prev.originalCashierUserId || prev.userId,
              userId: target.id,
            }
          : prev
      );
      showToast(
        language === 'ar'
          ? `تم التبديل المؤقت إلى: ${target.nameAr}`
          : `Switched temporarily to: ${target.nameEn}`,
        'info'
      );
      return { ok: true };
    },
    [db.users, language, session, showToast]
  );

  const revertTemporaryUser = useCallback(() => {
    setSession((prev) => {
      if (!prev || !prev.originalCashierUserId) return prev;
      return {
        ...prev,
        userId: prev.originalCashierUserId,
        originalCashierUserId: undefined,
      };
    });
  }, []);

  const currentUser = session ? db.users.find((u) => u.id === session.userId) || null : null;
  const currentBranch = session ? db.branches.find((b) => b.id === session.branchId) || db.branches[0] || null : null;
  const currentMachine = session ? db.machines.find((m) => m.id === session.machineId) || db.machines[0] || null : null;

  return (
    <PosContext.Provider
      value={{
        db,
        loading,
        session,
        currentUser,
        currentBranch,
        currentMachine,
        language,
        t,
        activeScreenId,
        openScreenIds,
        navigateTo,
        closeScreen,
        setLanguage,
        login,
        logout,
        lockScreen,
        unlockScreen,
        switchUserTemporarily,
        revertTemporaryUser,
        updateDb,
        replaceDb,
        toasts,
        showToast,
        dismissToast,
        resumeInvoiceNo,
        setResumeInvoiceNo,
        customerDisplayOpen,
        setCustomerDisplayOpen,
        liveCartPreview,
        setLiveCartPreview,
      }}
    >
      {children}
    </PosContext.Provider>
  );
};

export function usePos() {
  const ctx = useContext(PosContext);
  if (!ctx) {
    throw new Error('usePos must be used within PosProvider');
  }
  return ctx;
}
