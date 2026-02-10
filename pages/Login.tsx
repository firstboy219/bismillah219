
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Wallet, Loader2, Lock, User, AlertCircle, X, CheckCircle2, RefreshCw, Database, AlertTriangle, Mail, Send } from 'lucide-react';
import { getConfig, getAllUsers, updateUser, addUser, migrateUserData } from '../services/mockDb';
import { addLogEntry } from '../services/activityLogger';
import { decodeJwt, GoogleJwtPayload } from '../services/authUtils';
import { User as UserType } from '../types';
import { pushUserDataToCloud, pullUserDataFromCloud } from '../services/cloudSync';

declare global {
  interface Window {
    google: any;
  }
}

interface LoginProps {
  onLogin: (role: 'admin' | 'user', userId: string) => void;
}

export default function Login({ onLogin }: LoginProps) {
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  
  // Forgot Password State
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  
  // Real Google Auth State
  const [googleSyncStatus, setGoogleSyncStatus] = useState<'idle' | 'verifying' | 'checking_db' | 'registering' | 'success'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [configClientId, setConfigClientId] = useState('');
  const [googleScriptLoaded, setGoogleScriptLoaded] = useState(false);
  const [isGsiInitialized, setIsGsiInitialized] = useState(false);

  const navigate = useNavigate();

  // Load Google Client ID from Settings
  useEffect(() => {
    const config = getConfig();
    if (config.googleClientId) {
      setConfigClientId(config.googleClientId);
    }
  }, []);

  // Initialize Google Button (Robust Loading)
  useEffect(() => {
    const initializeGsi = () => {
      if (window.google && configClientId && !isGsiInitialized) {
        try {
          window.google.accounts.id.initialize({
            client_id: configClientId,
            callback: handleGoogleCallback,
            auto_select: false,
            cancel_on_tap_outside: true
          });
          setGoogleScriptLoaded(true);
          setIsGsiInitialized(true);
          console.log("GSI Initialized");
        } catch (e) {
          console.error("GSI Initialization Error:", e);
          setError("Gagal inisialisasi Google Sign-In. Cek Client ID.");
        }
      }
    };

    // Check immediately
    initializeGsi();

    // Poll for script loading if not ready
    const intervalId = setInterval(() => {
      if (isGsiInitialized) {
        clearInterval(intervalId);
      } else {
        initializeGsi();
      }
    }, 500);

    return () => clearInterval(intervalId);
  }, [configClientId, isGsiInitialized]);

  // --- SESSION TOKEN GENERATOR (Offline Fallback) ---
  const generateSessionToken = () => {
      return `sess-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  };

  // --- REAL GOOGLE CALLBACK HANDLER (SERVER INTEGRATED) ---
  const handleGoogleCallback = async (response: any) => {
    try {
      setGoogleSyncStatus('verifying');
      setSyncMessage('Menerima Token dari Google...');
      setLoading(true);

      const idToken = response.credential;
      const payload: GoogleJwtPayload | null = decodeJwt(idToken);

      if (!payload) {
        throw new Error("Gagal membaca data dari Google.");
      }

      console.log("Google Data Received:", payload);
      
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

      // --- SERVER-SIDE EXCHANGE FLOW (CRITICAL FIX) ---
      if (baseUrl) {
          setSyncMessage('Autentikasi ke Server...');
          
          try {
              // 1. Call Backend API
              const res = await fetch(`${baseUrl}/api/auth/google`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      token: idToken,
                      user: {
                          uid: payload.sub,
                          email: payload.email,
                          displayName: payload.name,
                          photoURL: payload.picture
                      }
                  })
              });

              if (!res.ok) {
                  const errData = await res.json();
                  throw new Error(errData.error || "Gagal Login ke Server");
              }

              const data = await res.json();
              const serverUser = data.user;
              
              // 2. SAVE SESSION TOKEN (CRITICAL)
              if (serverUser.sessionToken) {
                  localStorage.setItem('paydone_session_token', serverUser.sessionToken);
              } else {
                  throw new Error("Server tidak mengembalikan Session Token.");
              }
              
              // 3. FORCE FULL SYNC
              setGoogleSyncStatus('checking_db');
              setSyncMessage('Sinkronisasi Data Cloud...');
              await pullUserDataFromCloud(serverUser.id, true);

              // 4. FINALIZE
              setGoogleSyncStatus('success');
              setSyncMessage('Login Berhasil!');
              await new Promise(r => setTimeout(r, 800));
              
              onLogin(serverUser.role, serverUser.id);
              navigate(serverUser.role === 'admin' ? '/admin' : '/app');
              return;

          } catch (serverErr: any) {
              console.warn("Server auth failed, attempting offline fallback...", serverErr);
              if (!confirm("Gagal koneksi ke server. Lanjut dengan mode Offline? Data mungkin tidak tersinkron.")) {
                  throw serverErr;
              }
          }
      }

      // --- OFFLINE / LOCAL FALLBACK LOGIC ---
      const stableUserId = payload.sub;
      const sessionToken = generateSessionToken();

      setGoogleSyncStatus('checking_db');
      setSyncMessage(`Halo ${payload.given_name}, mengecek database lokal...`);
      
      await new Promise(r => setTimeout(r, 500));

      const users = getAllUsers();
      let user = users.find(u => u.email === payload.email);

      if (!user) {
          setGoogleSyncStatus('registering');
          setSyncMessage('Akun baru. Mendaftarkan profil lokal...');
          
          await new Promise(r => setTimeout(r, 800));

          user = {
              id: stableUserId,
              username: payload.name, 
              email: payload.email,
              role: 'user',
              status: 'active',
              createdAt: new Date().toISOString(),
              lastLogin: new Date().toISOString(),
              password: '', 
              photoUrl: payload.picture,
              sessionToken: sessionToken
          };
          
          addUser(user);
          addLogEntry('user', user.username, 'Register via Google', `Offline Google Sign-In`, 'Security');
      } else {
          // MIGRATION CHECK
          if (user.id !== stableUserId) {
              console.log(`[AUTH] Migrating User ID from ${user.id} to ${stableUserId}`);
              migrateUserData(user.id, stableUserId);
              user.id = stableUserId;
          }

          updateUser({ 
              ...user, 
              lastLogin: new Date().toISOString(), 
              photoUrl: payload.picture,
              sessionToken: sessionToken
          });
          addLogEntry('user', user.username, 'Login via Google', `Offline Google Login`, 'Security');
      }

      localStorage.setItem('paydone_session_token', sessionToken);
      
      // Fire and forget push to cloud if URL becomes available later
      if (baseUrl) {
          pushUserDataToCloud(stableUserId, { users: [user] });
      }

      setGoogleSyncStatus('success');
      setSyncMessage('Berhasil (Mode Offline)!');
      
      await new Promise(r => setTimeout(r, 800));

      onLogin('user', stableUserId);
      navigate('/app');

    } catch (err: any) {
      console.error(err);
      setGoogleSyncStatus('idle');
      setError("Gagal Login Google: " + err.message);
      setLoading(false);
    }
  };

  const triggerGoogleLogin = () => {
    if (!configClientId) {
        alert("Google Client ID belum disetting! Masuk sebagai Admin -> Settings -> System Config untuk mengisi Client ID.");
        return;
    }
    if (window.google) {
        if (!isGsiInitialized) {
            alert("Google Sign-In belum siap. Tunggu sebentar atau refresh halaman.");
            return;
        }
        window.google.accounts.id.prompt((notification: any) => {
            if (notification.isNotDisplayed()) {
                const reason = notification.getNotDisplayedReason();
                console.warn("GSI Prompt Not Displayed:", reason);
                if (reason === 'browser_not_supported') {
                    setError("Browser tidak mendukung Google Sign-In.");
                } else if (reason === 'suppressed_by_user') {
                    setError("Login dibatalkan oleh user (Cool-down period). Reload halaman.");
                } else {
                    setError(`Google Sign-In tidak muncul (${reason}). Cek Console jika ada error Origin.`);
                }
            }
        });
    } else {
        setError("Google Script gagal dimuat. Cek koneksi internet.");
    }
  };

  const handleLoginSuccess = async (user: any, passwordUsed: string) => {
      // 2. Ambil Token dari Response Server
      const serverToken = user.sessionToken;
      if (!serverToken) {
          throw new Error("Server tidak memberikan Session Token!");
      }

      // 3. Simpan Token ke LocalStorage (PENTING!)
      localStorage.setItem('paydone_session_token', serverToken);
      
      // 4. Update Local MockDB with latest user info (to sync local state cache)
      updateUser({
          ...user,
          password: passwordUsed 
      });

      // 5. Tarik Data Terbaru (Force Full Sync)
      // Gunakan user.id dari server
      await pullUserDataFromCloud(user.id, true);

      // 6. Masuk Dashboard
      onLogin(user.role, user.id);
      addLogEntry(user.role, user.username, 'Login', 'Authenticated via Cloud API', 'Security');
      navigate(user.role === 'admin' ? '/admin' : '/app');
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // --- BYPASS LOGIC: DUMMY ACCOUNTS (NO DB CHECK) ---
    // Memenuhi request: user: admin/123 dan user: user/123
    if ((username === 'admin' && password === '123') || (username === 'user' && password === '123')) {
        const isAdm = username === 'admin';
        const dummyId = isAdm ? 'u1' : 'u2';
        const dummyRole = isAdm ? 'admin' : 'user';
        
        setTimeout(() => {
            // 1. Set Dummy Token
            localStorage.setItem('paydone_session_token', `dummy-bypass-${Date.now()}`);
            
            // 2. Ensure Local DB has this user (Prevent Crash on Dashboard Load)
            const localUsers = getAllUsers();
            if (!localUsers.find(u => u.id === dummyId)) {
                addUser({
                    id: dummyId,
                    username: username,
                    email: `${username}@paydone.id`,
                    password: '123',
                    role: dummyRole,
                    status: 'active',
                    createdAt: new Date().toISOString()
                });
            }

            // 3. Login Success
            onLogin(dummyRole, dummyId);
            addLogEntry(dummyRole, username, 'Login', 'Authorized via Dummy Bypass', 'Security');
            navigate(isAdm ? '/admin' : '/app');
            setLoading(false);
        }, 500); // Simulasi delay kecil
        return;
    }

    try {
        const config = getConfig();
        const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
        
        // 1. STRICT BACKEND LOGIN
        if (baseUrl) {
            const executeLogin = async () => {
                const res = await fetch(`${baseUrl}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: username, password })
                });
                if (!res.ok) {
                    const err = await res.json();
                    throw new Error(err.error || "Login Gagal");
                }
                return await res.json();
            };

            try {
                // Attempt 1: Direct Login
                const data = await executeLogin();
                await handleLoginSuccess(data.user, password);
                return;

            } catch (apiError: any) {
                // AUTO-SEED LOGIC: If Invalid Credentials AND User exists locally (e.g. initial setup)
                // This fixes the "Invalid credentials" error when connecting to a fresh backend with existing local users.
                if (apiError.message === 'Invalid credentials' || apiError.message?.includes('Invalid credentials')) {
                    const localUsers = getAllUsers();
                    const localMatch = localUsers.find(u => (u.username === username || u.email === username) && u.password === password);
                    
                    if (localMatch) {
                        console.log("[Auth] Local user found but missing on server. Attempting auto-seed...");
                        try {
                            // Seed the user to backend
                            const seedRes = await fetch(`${baseUrl}/api/sync`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ users: [localMatch] })
                            });
                            
                            if (seedRes.ok) {
                                // Wait briefly for DB commit
                                await new Promise(r => setTimeout(r, 1000));
                                
                                // Retry Login
                                const retryData = await executeLogin();
                                await handleLoginSuccess(retryData.user, password);
                                return;
                            } else {
                                console.error("Auto-seed failed with status:", seedRes.status);
                            }
                        } catch (seedErr) {
                            console.error("Auto-seed failed:", seedErr);
                            // Throw original error if seeding fails
                        }
                    }
                }
                // Strict Error Handling: If API Configured and not auto-seeded, show error.
                console.error("API Login Error:", apiError);
                throw apiError;
            }
        }

        // 2. FALLBACK: LOCAL DB CHECK (Only if NO Backend URL Configured)
        const users = getAllUsers();
        const user = users.find(u => (u.username === username || u.email === username) && u.password === password);

        if (user) {
             if (user.status === 'inactive') {
                 throw new Error('Akun Anda dinonaktifkan. Hubungi admin.');
             }
             
             // In local mode, we generate token manually
             const sessionToken = generateSessionToken();
             const updatedUser = { ...user, lastLogin: new Date().toISOString(), sessionToken };
             
             updateUser(updatedUser);
             localStorage.setItem('paydone_session_token', sessionToken);
             
             // Try to push to cloud if possible (Fire and Forget)
             if (baseUrl) {
                 pushUserDataToCloud(user.id, { users: [updatedUser] }).catch(err => console.error("Auto-seed failed", err));
             }

             await pullUserDataFromCloud(user.id, true).catch(() => {});

             onLogin(user.role, user.id); 
             addLogEntry(user.role, user.username, 'Login', `Login via Local Fallback`, 'Security');
             
             navigate(user.role === 'admin' ? '/admin' : '/app');
        } else {
            throw new Error('Username atau password salah.');
        }

    } catch (err: any) {
        setError(err.message || 'Login Gagal');
    } finally {
        setLoading(false);
    }
  };

  const handleForgotPassword = (e: React.FormEvent) => {
      e.preventDefault();
      if (!forgotEmail) return;
      setForgotLoading(true);
      
      setTimeout(() => {
          setForgotLoading(false);
          alert(`Link reset password telah dikirim ke ${forgotEmail}. (Ini simulasi)`);
          setShowForgot(false);
          setForgotEmail('');
      }, 1500);
  };

  const performMockGoogleLogin = () => {
      const mockUser = {
          name: 'Demo User (Mock)',
          email: 'demo@paydone.id',
          picture: 'https://api.dicebear.com/7.x/avataaars/svg?seed=demo',
          sub: 'mock-google-id-123456789'
      };
      handleGoogleCallback({
          credential: `header.${btoa(JSON.stringify(mockUser))}.signature`
      });
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-4 relative">
      
      {/* FORGOT PASSWORD MODAL */}
      {showForgot && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
              <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl relative">
                  <button onClick={() => setShowForgot(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20}/></button>
                  <div className="text-center mb-6">
                      <div className="h-12 w-12 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-3">
                          <Lock size={20}/>
                      </div>
                      <h3 className="text-xl font-bold text-slate-900">Lupa Password?</h3>
                      <p className="text-sm text-slate-500 mt-1">Masukkan email Anda untuk menerima instruksi reset.</p>
                  </div>
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                      <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Email Terdaftar</label>
                          <input 
                            type="email" required
                            className="w-full border p-2 rounded-lg"
                            placeholder="nama@email.com"
                            value={forgotEmail}
                            onChange={e => setForgotEmail(e.target.value)}
                          />
                      </div>
                      <button 
                        type="submit" 
                        disabled={forgotLoading}
                        className="w-full py-2 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50 flex justify-center items-center gap-2"
                      >
                          {forgotLoading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                          Kirim Link Reset
                      </button>
                  </form>
              </div>
          </div>
      )}

      <div className="w-full max-w-md space-y-8">
        
        {/* Header */}
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2 text-brand-700 mb-6">
            <Wallet className="h-10 w-10" />
            <span className="font-bold text-2xl tracking-tight">Paydone.id</span>
          </Link>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Selamat Datang Kembali</h2>
          <p className="mt-2 text-slate-500">Masuk untuk mengelola strategi keuangan Anda.</p>
        </div>

        {/* Sync Progress Overlay (Replaces Modal) */}
        {googleSyncStatus !== 'idle' && (
           <div className="fixed inset-0 bg-white/90 backdrop-blur-md z-50 flex flex-col items-center justify-center animate-fade-in">
              <div className="text-center p-8 max-w-sm w-full">
                 <div className="relative mb-6 mx-auto w-fit">
                    {googleSyncStatus === 'success' ? (
                       <div className="h-20 w-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center animate-bounce mx-auto">
                          <CheckCircle2 size={40} />
                       </div>
                    ) : (
                       <>
                          <div className="h-20 w-20 bg-white border-2 border-slate-100 rounded-full flex items-center justify-center relative z-10 mx-auto">
                             <img src="https://www.svgrepo.com/show/475656/google-color.svg" className="h-10 w-10" alt="Google" />
                          </div>
                          <div className="absolute top-0 left-0 w-full h-full rounded-full border-4 border-t-blue-500 border-r-transparent border-b-transparent border-l-transparent animate-spin"></div>
                       </>
                    )}
                 </div>
                 
                 <h3 className="text-xl font-bold text-slate-900 mb-2">
                    {googleSyncStatus === 'success' ? 'Login Berhasil' : 'Sinkronisasi Google'}
                 </h3>
                 <p className="text-slate-500 text-sm mb-8 animate-pulse">{syncMessage}</p>

                 <div className="space-y-4 text-left bg-slate-50 p-6 rounded-xl border border-slate-100">
                    <StepItem status={googleSyncStatus} step="verifying" label="Verifikasi Token Google" />
                    <StepItem status={googleSyncStatus} step="checking_db" label="Cek Database" />
                    <StepItem status={googleSyncStatus} step="registering" label="Setup Profil Akun" />
                 </div>
              </div>
           </div>
        )}

        {/* Form Card */}
        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/50">
          <form className="space-y-6" onSubmit={handleManualSubmit}>
            
            {error && (
              <div className="p-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg flex flex-col gap-2">
                <div className="flex items-center gap-2">
                    <AlertCircle size={16} />
                    <span>{error}</span>
                </div>
                {error.includes("Origin") || error.includes("console") ? (
                    <div className="text-xs text-slate-500 ml-6">
                        Info: Jika ini environment dev/preview, URL mungkin belum di-whitelist di Google Cloud Console.
                        <br/>
                        <button type="button" onClick={performMockGoogleLogin} className="text-brand-600 underline mt-1 font-bold">
                            Gunakan Login Simulasi
                        </button>
                    </div>
                ) : null}
              </div>
            )}

            {!configClientId && (
               <div className="p-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg">
                  <strong>Admin Info:</strong> Google Client ID belum diset. Login Google tidak akan berfungsi. Set di menu Admin.
               </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username / Email</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User size={18} />
                </div>
                <input
                  type="text" required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full pl-10 rounded-lg border border-slate-300 py-2.5 focus:ring-2 focus:ring-brand-500 outline-none"
                  placeholder="user atau admin"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <button type="button" onClick={() => setShowForgot(true)} className="text-xs font-semibold text-brand-600 hover:text-brand-500">Lupa password?</button>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock size={18} />
                </div>
                <input
                  type="password" required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-10 rounded-lg border border-slate-300 py-2.5 focus:ring-2 focus:ring-brand-500 outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 focus:outline-none transition-all disabled:opacity-70"
            >
              {loading ? <Loader2 className="animate-spin h-5 w-5" /> : 'Masuk ke Dashboard'}
            </button>
          </form>

          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-white text-slate-500">Atau lanjutkan dengan</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3">
              <button 
                type="button"
                onClick={triggerGoogleLogin}
                disabled={!isGsiInitialized}
                className="w-full inline-flex justify-center items-center py-2.5 px-4 border border-slate-200 rounded-lg shadow-sm bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
              >
                {!isGsiInitialized && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                <img className="h-5 w-5 mr-2" src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" />
                Sign in with Google
              </button>
            </div>
          </div>
        </div>

        <p className="text-center text-sm text-slate-500">
          Belum punya akun?{' '}
          <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-500">
            Daftar gratis sekarang
          </Link>
        </p>
      </div>
    </div>
  );
}

// Helper component for visualization steps
function StepItem({ status, step, label }: { status: string, step: string, label: string }) {
    const stepsOrder = ['verifying', 'checking_db', 'registering', 'success'];
    const currentIdx = stepsOrder.indexOf(status);
    const stepIdx = stepsOrder.indexOf(step);
    
    let icon = <div className="w-4 h-4 rounded-full border border-slate-300" />;
    let textColor = "text-slate-400";

    if (currentIdx > stepIdx || status === 'success') {
        icon = <CheckCircle2 size={16} className="text-green-500" />;
        textColor = "text-green-700 font-medium";
    } else if (currentIdx === stepIdx) {
        icon = <Loader2 size={16} className="text-blue-500 animate-spin" />;
        textColor = "text-blue-600 font-bold";
    }

    return (
        <div className={`flex items-center gap-3 text-sm ${textColor} transition-all`}>
            {icon} <span>{label}</span>
        </div>
    );
}
