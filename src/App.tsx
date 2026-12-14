import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { PublicLanding } from './components/PublicLanding';
import { AdminDashboard } from './components/AdminDashboard';
import { JuriDashboard } from './components/JuriDashboard';
import { VoterDashboard } from './components/VoterDashboard';
import { DanaPaymentModal } from './components/DanaPaymentModal';
import { StorageService } from './services/storage';
import { soundService } from './services/sound';
import { signOutFromSupabase } from './services/supabaseClient.js';
import { EventConfig, User } from './types';
import {
  Lock,
  User as UserIcon,
  X,
  LogIn,
  Shield,
  Award,
  Vote,
  Sparkles,
  AlertCircle,
  KeyRound,
  CheckCircle2
} from 'lucide-react';

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => StorageService.getCurrentUser());
  const [eventConfig, setEventConfig] = useState<EventConfig>(() => StorageService.getEventConfig());
  const [currentView, setCurrentView] = useState<'public' | 'dashboard'>(() => {
    const user = StorageService.getCurrentUser();
    return user ? 'dashboard' : 'public';
  });

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isDanaModalOpen, setIsDanaModalOpen] = useState(false);

  // Login form state
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');

  const refreshState = useCallback(() => {
    setCurrentUser(StorageService.getCurrentUser());
    setEventConfig(StorageService.getEventConfig());
  }, []);

  useEffect(() => {
    // Sinkronisasi otomatis dari database Supabase saat aplikasi dibuka
    StorageService.syncFromSupabase().then(() => {
      refreshState();
    });

    const cleanup = StorageService.onRemoteChange(() => {
      refreshState();
    });

    return () => {
      cleanup();
    };
  }, [refreshState]);

  const handleLogout = () => {
    soundService.playClick();
    signOutFromSupabase().catch(() => {});
    StorageService.setCurrentUser(null);
    setCurrentUser(null);
    setCurrentView('public');
  };

  const handleUpdateEventConfig = (cfg: EventConfig) => {
    setEventConfig(cfg);
    StorageService.saveEventConfig(cfg);
  };

  const handleOpenLogin = () => {
    soundService.playClick();
    setLoginError('');
    setIsLoginModalOpen(true);
  };

  const handleOpenVotingModal = () => {
    soundService.playClick();
    if (!currentUser) {
      setIsLoginModalOpen(true);
    } else {
      setIsDanaModalOpen(true);
    }
  };

  const handleLoginFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    soundService.playClick();

    const users = StorageService.getUsers();
    const matched = users.find(
      u => u.username.toLowerCase() === usernameInput.trim().toLowerCase() && u.password === passwordInput
    );

    if (!matched) {
      setLoginError('Nama pengguna atau kata sandi tidak cocok. Silakan periksa kembali.');
      return;
    }

    soundService.playSuccessFanfare();
    StorageService.setCurrentUser(matched);
    setCurrentUser(matched);
    setIsLoginModalOpen(false);
    setUsernameInput('');
    setPasswordInput('');
    setCurrentView('dashboard');
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col font-sans">
      {/* Global Navbar */}
      <Navbar
        currentUser={currentUser}
        eventConfig={eventConfig}
        currentView={currentView}
        onNavigateView={(view) => {
          soundService.playClick();
          setCurrentView(view);
        }}
        onOpenLogin={handleOpenLogin}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full">
        {currentView === 'public' || !currentUser ? (
          <PublicLanding
            eventConfig={eventConfig}
            onOpenLogin={handleOpenLogin}
            onOpenVotingModal={handleOpenVotingModal}
          />
        ) : (
          <>
            {(currentUser.role === 'super_admin' ||
              currentUser.role === 'shadow_admin' ||
              currentUser.role === 'bidang_kegiatan' ||
              currentUser.role === 'bendahara') && (
              <AdminDashboard
                currentUser={currentUser}
                eventConfig={eventConfig}
                onUpdateEventConfig={handleUpdateEventConfig}
                onLogout={handleLogout}
                onViewPublic={() => {
                  soundService.playClick();
                  setCurrentView('public');
                }}
              />
            )}

            {currentUser.role === 'juri' && (
              <JuriDashboard
                currentUser={currentUser}
                onLogout={handleLogout}
              />
            )}

            {currentUser.role === 'voter' && (
              <VoterDashboard
                currentUser={currentUser}
                eventConfig={eventConfig}
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </main>

      {/* DANA Payment Topup Modal */}
      {currentUser && (
        <DanaPaymentModal
          currentUser={currentUser}
          eventConfig={eventConfig}
          isOpen={isDanaModalOpen}
          onClose={() => setIsDanaModalOpen(false)}
          onSuccess={() => {
            setIsDanaModalOpen(false);
            refreshState();
          }}
        />
      )}

      {/* Login & Role Selection Modal */}
      {isLoginModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-stone-900 border border-amber-600/50 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button
              onClick={() => setIsLoginModalOpen(false)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-100 p-1.5 rounded-lg hover:bg-stone-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-600 to-yellow-400 p-0.5 shadow-md flex items-center justify-center">
                <div className="w-full h-full bg-stone-950 rounded-[10px] flex items-center justify-center">
                  <KeyRound className="w-6 h-6 text-amber-400" />
                </div>
              </div>
              <div>
                <h3 className="text-lg font-bold text-amber-200 font-display">
                  Masuk ke Sistem Digital
                </h3>
                <p className="text-xs text-stone-400">
                  Masukkan username dan kata sandi resmi Anda untuk melanjutkan
                </p>
              </div>
            </div>

            {loginError && (
              <div className="mb-4 p-3 bg-red-950/60 border border-red-500/50 rounded-xl text-xs text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleLoginFormSubmit} className="space-y-3.5">

              <div>
                <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={usernameInput}
                  onChange={e => setUsernameInput(e.target.value)}
                  placeholder="Masukkan username"
                  className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-xl text-xs text-stone-100 focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                  Kata Sandi
                </label>
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={e => setPasswordInput(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-xl text-xs text-stone-100 focus:border-amber-500 outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-bold rounded-xl text-xs shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 mt-4"
              >
                <LogIn className="w-4 h-4" />
                <span>Masuk Sekarang</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
