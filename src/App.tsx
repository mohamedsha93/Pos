import React from 'react';
import { PosProvider, usePos } from './context/PosContext';
import { LoginScreen } from './components/LoginScreen';
import { MainLayout } from './components/MainLayout';

const AppShell: React.FC = () => {
  const { session, loading } = usePos();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-700 text-sm font-medium">
        جاري تحميل نظام أونكس برو لنقاط البيع...
      </div>
    );
  }

  return session ? <MainLayout /> : <LoginScreen />;
};

export default function App() {
  return (
    <PosProvider>
      <AppShell />
    </PosProvider>
  );
}
