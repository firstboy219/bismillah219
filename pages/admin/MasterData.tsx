
import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Save, X, Building2, Percent, Settings, Key, Lock, Loader2, Link as LinkIcon, Globe, FileCode, Users, Search, Shield, Eye, Skull, RefreshCcw, UserX, UserCheck, TrendingDown, AlertTriangle, Cloud, CloudOff } from 'lucide-react';
import { getConfig, saveConfig, getAllUsers, getUserData, updateUser } from '../../services/mockDb';
import { User, DebtItem } from '../../types';
import { formatCurrency } from '../../services/financeUtils';

interface BankData {
  id: string;
  name: string;
  promoRate: number;
  fixedYear: number;
  type: 'KPR' | 'KKB' | 'KTA';
}

export default function MasterData() {
  const [activeTab, setActiveTab] = useState<'users' | 'banks' | 'types' | 'config'>('users');
  const [isLoading, setIsLoading] = useState(false);

  // --- BANK DATA STATE ---
  const [banks, setBanks] = useState<BankData[]>([]);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState<Partial<BankData>>({});

  // --- USER DATA STATE ---
  const [users, setUsers] = useState<any[]>([]);
  const [userFilter, setUserFilter] = useState('');
  const [userLoading, setUserLoading] = useState(false);
  const [dataSource, setDataSource] = useState<'cloud' | 'local'>('local');
  const [selectedUser, setSelectedUser] = useState<any>(null); // For Inspect
  const [userDebts, setUserDebts] = useState<DebtItem[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  // --- CONFIG STATE ---
  const [sysConfig, setSysConfig] = useState({
      geminiApiKey: '',
      backendUrl: '', 
      sourceCodeUrl: '',
      isSaving: false
  });

  useEffect(() => {
      // Load local config on mount
      const conf = getConfig();
      setSysConfig(prev => ({ 
          ...prev, 
          geminiApiKey: conf.geminiApiKey || '',
          backendUrl: conf.backendUrl || '', 
          sourceCodeUrl: conf.sourceCodeUrl || '' 
      }));
      
      // Initial Fetch based on Tab
      if (activeTab === 'banks') fetchBanks();
      if (activeTab === 'users') fetchUsers();
  }, [activeTab]);

  // --- HELPERS ---
  const getHeaders = () => {
      const token = localStorage.getItem('paydone_session_token') || '';
      return {
          'Content-Type': 'application/json',
          'x-session-token': token
      };
  };

  // --- USER MANAGEMENT LOGIC ---
  const fetchUsers = async () => {
      setUserLoading(true);
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

      if (baseUrl) {
          // CLOUD MODE
          try {
              const res = await fetch(`${baseUrl}/api/admin/users`, {
                  headers: getHeaders()
              });
              
              if (res.ok) {
                  const data = await res.json();
                  const enriched = data.map((u: any) => ({
                      ...u,
                      dsr: u.totalIncome > 0 ? (u.monthlyObligation / u.totalIncome) * 100 : 0
                  }));
                  setUsers(enriched);
                  setDataSource('cloud');
              } else {
                  console.warn("Failed to fetch users from cloud, falling back to local.");
                  fetchUsersLocal();
              }
          } catch (e) {
              console.error("API Error fetching users:", e);
              fetchUsersLocal();
          }
      } else {
          fetchUsersLocal();
      }
      setUserLoading(false);
  };

  const fetchUsersLocal = () => {
      const allUsers = getAllUsers();
      const enriched = allUsers.map(u => {
          const data = getUserData(u.id);
          const totalDebt = data.debts.reduce((a, b) => a + b.remainingPrincipal, 0);
          const totalIncome = data.incomes.reduce((a, b) => a + b.amount, 0);
          const monthlyObligation = data.debts.reduce((a, b) => a + b.monthlyPayment, 0);
          const dsr = totalIncome > 0 ? (monthlyObligation / totalIncome) * 100 : 0;
          
          return { ...u, totalDebt, totalIncome, monthlyObligation, dsr };
      });
      setUsers(enriched);
      setDataSource('local');
  };

  const toggleUserStatus = async (user: any) => {
      const newStatus = user.status === 'active' ? 'inactive' : 'active';
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

      if (baseUrl) {
          try {
              await fetch(`${baseUrl}/api/admin/users/${user.id}/status`, {
                  method: 'PATCH',
                  headers: getHeaders(),
                  body: JSON.stringify({ status: newStatus })
              });
              fetchUsers(); // Reload from cloud
          } catch (e) {
              alert("Failed to update status on server.");
          }
      } else {
          updateUser({ ...user, status: newStatus });
          fetchUsersLocal();
      }
  };

  const handleInspectUser = async (user: any) => {
      setSelectedUser(user);
      setInspectLoading(true);
      setUserDebts([]);

      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

      if (baseUrl && dataSource === 'cloud') {
          try {
              const res = await fetch(`${baseUrl}/api/admin/users/${user.id}/financials`, {
                  headers: getHeaders()
              });
              if (res.ok) {
                  const data = await res.json();
                  setUserDebts(data.debts || []);
              } else {
                  // Fallback
                  const data = getUserData(user.id);
                  setUserDebts(data.debts);
              }
          } catch (e) {
              const data = getUserData(user.id);
              setUserDebts(data.debts);
          }
      } else {
          const data = getUserData(user.id);
          setUserDebts(data.debts);
      }
      setInspectLoading(false);
  };

  const handleKillSession = async (user: User) => {
      const adminKey = prompt(`Enter Project ID to confirm KILL SESSION for ${user.username}:`);
      if (!adminKey) return;

      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
      
      if (!baseUrl) {
          alert("Backend URL not configured. Cannot kill session.");
          return;
      }

      try {
          const res = await fetch(`${baseUrl}/api/admin/kill-session`, {
              method: 'POST',
              headers: getHeaders(),
              body: JSON.stringify({ targetUserId: user.id, adminKey })
          });

          if (res.ok) {
              alert("Session KILLED. User will be logged out immediately.");
          } else {
              const err = await res.json();
              alert("Failed to kill session: " + err.error);
          }
      } catch (e: any) {
          alert("Error: " + e.message);
      }
  };

  const handleResetUser = async (user: User) => {
      if (!confirm(`Hapus SEMUA data transaksi untuk user ${user.username}? Tindakan ini tidak dapat dibatalkan.`)) return;
      
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
      if (!baseUrl) {
          alert("Backend URL not configured.");
          return;
      }

      try {
          const res = await fetch(`${baseUrl}/api/admin/reset-user-data`, {
              method: 'POST',
              headers: getHeaders(),
              body: JSON.stringify({ targetUserId: user.id })
          });

          if (res.ok) {
              alert("Data user berhasil direset!");
              fetchUsers();
          } else {
              const err = await res.json();
              alert("Gagal reset: " + err.error);
          }
      } catch (e: any) {
          alert("Error connecting to server: " + e.message);
      }
  };

  const filteredUsers = users.filter(u => 
    u.username.toLowerCase().includes(userFilter.toLowerCase()) || 
    u.email.toLowerCase().includes(userFilter.toLowerCase())
  );

  // --- BANK LOGIC ---
  const fetchBanks = async () => {
      setIsLoading(true);
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
      
      const fallbackBanks: BankData[] = [
        { id: '1', name: 'Bank Mandiri (Local)', promoRate: 6.5, fixedYear: 3, type: 'KPR' },
        { id: '2', name: 'BCA (Local)', promoRate: 5.5, fixedYear: 2, type: 'KPR' }
      ];

      if (!baseUrl) {
          setBanks(fallbackBanks);
          setIsLoading(false);
          return;
      }

      try {
          const res = await fetch(`${baseUrl}/api/admin/banks`);
          if (res.ok) {
              const data = await res.json();
              setBanks(data);
          } else {
              setBanks(fallbackBanks);
          }
      } catch (e) {
          setBanks(fallbackBanks);
      } finally {
          setIsLoading(false);
      }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const config = getConfig();
    const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

    const payload = { ...formData, id: formData.id || `bank-${Date.now()}` };

    try {
        if (baseUrl) {
            await fetch(`${baseUrl}/api/admin/banks`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            await fetchBanks();
        } else {
            if (formData.id) setBanks(banks.map(b => b.id === formData.id ? { ...b, ...formData as BankData } : b));
            else setBanks([...banks, { ...formData as BankData, id: Date.now().toString() }]);
        }
        setIsFormOpen(false);
    } catch (e) { alert("Gagal menyimpan."); } finally { setIsLoading(false); }
  };

  const handleDeleteBank = async (id: string) => {
    if (!confirm("Hapus bank ini?")) return;
    setIsLoading(true);
    const config = getConfig();
    const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';

    try {
        if (baseUrl) {
            await fetch(`${baseUrl}/api/admin/banks/${id}`, { method: 'DELETE' });
            await fetchBanks();
        } else {
            setBanks(banks.filter(b => b.id !== id));
        }
    } catch (e) { alert("Gagal menghapus."); } finally { setIsLoading(false); }
  };

  const handleSaveSysConfig = async (e: React.FormEvent) => {
      e.preventDefault();
      setSysConfig(prev => ({ ...prev, isSaving: true }));
      try {
          saveConfig({ 
              geminiApiKey: sysConfig.geminiApiKey,
              backendUrl: sysConfig.backendUrl,
              sourceCodeUrl: sysConfig.sourceCodeUrl
          });
          const targetUrl = (sysConfig.backendUrl || getConfig().backendUrl || '').replace(/\/$/, '');
          if (targetUrl) {
              await fetch(`${targetUrl}/api/sync`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      appSettings: { 
                          gemini_api_key: sysConfig.geminiApiKey,
                          backend_url: sysConfig.backendUrl, 
                          source_code_url: sysConfig.sourceCodeUrl,
                          updated_at: new Date().toISOString()
                      }
                  })
              });
              alert("Konfigurasi disimpan ke Cloud & Local!");
          } else {
              alert("Disimpan ke Local.");
          }
      } catch (err) { alert("Gagal cloud sync: " + err); } finally { setSysConfig(prev => ({ ...prev, isSaving: false })); }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Master Data & Users</h2>
          <p className="text-slate-500 text-sm">Centralized management for application resources.</p>
        </div>
        {activeTab === 'banks' && (
            <button onClick={() => { setFormData({ name: '', promoRate: 0, fixedYear: 1, type: 'KPR' }); setIsFormOpen(true); }} className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 transition shadow-lg">
                <Plus size={18} /> Tambah Bank
            </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button onClick={() => setActiveTab('users')} className={`px-6 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'users' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>User Management</button>
        <button onClick={() => setActiveTab('banks')} className={`px-6 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'banks' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>Bank Partner</button>
        <button onClick={() => setActiveTab('config')} className={`px-6 py-3 text-sm font-medium border-b-2 transition ${activeTab === 'config' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>System Config</button>
      </div>

      {/* Content */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        
        {/* USERS TAB */}
        {activeTab === 'users' && (
            <div>
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                    <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
                        <input 
                            type="text" 
                            placeholder="Search users..." 
                            className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-brand-500"
                            value={userFilter}
                            onChange={(e) => setUserFilter(e.target.value)}
                        />
                    </div>
                    <div className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-2 ${dataSource === 'cloud' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                        {dataSource === 'cloud' ? <Cloud size={14}/> : <CloudOff size={14}/>}
                        Source: {dataSource === 'cloud' ? 'Cloud SQL' : 'Local Fallback'}
                    </div>
                </div>

                {userLoading ? (
                    <div className="p-12 text-center text-slate-400 flex flex-col items-center"><Loader2 className="animate-spin mb-2" size={32} /><p>Loading user data...</p></div>
                ) : (
                    <table className="w-full text-sm text-left">
                        <thead className="bg-white text-slate-500 border-b">
                            <tr>
                                <th className="px-6 py-4 font-semibold">User</th>
                                <th className="px-6 py-4 font-semibold">Role</th>
                                <th className="px-6 py-4 font-semibold">Debt Load</th>
                                <th className="px-6 py-4 font-semibold">DSR Score</th>
                                <th className="px-6 py-4 font-semibold">Status</th>
                                <th className="px-6 py-4 font-semibold text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredUsers.map(user => (
                                <tr key={user.id} className="hover:bg-slate-50 transition">
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col"><span className="font-bold text-slate-900">{user.username}</span><span className="text-xs text-slate-500">{user.email}</span></div>
                                    </td>
                                    <td className="px-6 py-4"><span className="flex items-center gap-1">{user.role === 'admin' && <Shield size={14} className="text-purple-600" />}<span className="capitalize">{user.role}</span></span></td>
                                    <td className="px-6 py-4"><div className="font-mono font-medium text-slate-700">{formatCurrency(user.totalDebt)}</div><div className="text-[10px] text-slate-400">Inc: {formatCurrency(user.totalIncome)}</div></td>
                                    <td className="px-6 py-4"><span className={`px-2 py-1 rounded text-xs font-bold ${user.dsr > 50 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>{user.dsr.toFixed(1)}%</span></td>
                                    <td className="px-6 py-4"><span className={`px-2 py-1 rounded-full text-xs font-bold uppercase ${user.status === 'active' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>{user.status}</span></td>
                                    <td className="px-6 py-4 text-right">
                                        <div className="flex justify-end gap-2">
                                            {user.role !== 'admin' && (
                                                <>
                                                    <button onClick={() => handleInspectUser(user)} className="p-2 text-blue-600 hover:bg-blue-50 rounded border border-blue-100" title="Inspect"><Eye size={16}/></button>
                                                    <button onClick={() => handleKillSession(user)} className="p-2 text-red-600 hover:bg-red-50 rounded border border-red-100" title="Kill Session"><Skull size={16}/></button>
                                                    <button onClick={() => handleResetUser(user)} className="p-2 text-amber-600 hover:bg-amber-50 rounded border border-amber-100" title="Reset Data"><RefreshCcw size={16}/></button>
                                                    <button onClick={() => toggleUserStatus(user)} className="p-2 text-slate-600 hover:bg-slate-100 rounded border border-slate-200" title="Toggle Status">{user.status === 'active' ? <UserX size={16}/> : <UserCheck size={16}/>}</button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        )}

        {/* BANKS TAB */}
        {activeTab === 'banks' && (
          <div className="relative">
              {isLoading && <div className="absolute inset-0 bg-white/50 z-10 flex items-center justify-center"><Loader2 className="animate-spin text-brand-600"/></div>}
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Nama Bank</th>
                    <th className="px-6 py-4 font-semibold">Produk</th>
                    <th className="px-6 py-4 font-semibold">Bunga Promo (%)</th>
                    <th className="px-6 py-4 font-semibold">Masa Fixed (Thn)</th>
                    <th className="px-6 py-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {banks.map((bank) => (
                    <tr key={bank.id} className="hover:bg-slate-50 transition">
                      <td className="px-6 py-4 font-medium text-slate-900 flex items-center gap-3">
                        <div className="h-8 w-8 rounded bg-slate-100 flex items-center justify-center text-slate-500"><Building2 size={16} /></div>
                        {bank.name}
                      </td>
                      <td className="px-6 py-4"><span className="px-2 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">{bank.type}</span></td>
                      <td className="px-6 py-4 text-brand-600 font-bold">{bank.promoRate}%</td>
                      <td className="px-6 py-4">{bank.fixedYear} Tahun</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => { setFormData(bank); setIsFormOpen(true); }} className="p-2 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition"><Edit2 size={16} /></button>
                          <button onClick={() => handleDeleteBank(bank.id)} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
        )}

        {/* CONFIG TAB */}
        {activeTab === 'config' && (
            <div className="p-8 max-w-2xl">
                <div className="flex items-start gap-4 mb-6 bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <Settings className="text-blue-600 mt-1" size={24} />
                    <div>
                        <h3 className="text-blue-900 font-bold text-lg">Konfigurasi API & Environment</h3>
                        <p className="text-blue-700 text-sm mt-1">Atur endpoint server dan kunci rahasia (API Keys).</p>
                    </div>
                </div>
                <form onSubmit={handleSaveSysConfig} className="space-y-6">
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2 flex items-center gap-2"><Globe size={16} className="text-brand-600"/> Backend API URL</label>
                        <div className="relative"><input type="text" className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-brand-500 outline-none transition font-mono text-sm" placeholder="https://backend-app.run.app" value={sysConfig.backendUrl} onChange={e => setSysConfig({...sysConfig, backendUrl: e.target.value})} /><LinkIcon className="absolute left-3 top-3.5 text-slate-400" size={16} /></div>
                    </div>
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2 flex items-center gap-2"><FileCode size={16} className="text-brand-600"/> Link View Server.js</label>
                        <div className="relative"><input type="text" className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-brand-500 outline-none transition font-mono text-sm" placeholder="https://..." value={sysConfig.sourceCodeUrl} onChange={e => setSysConfig({...sysConfig, sourceCodeUrl: e.target.value})} /><LinkIcon className="absolute left-3 top-3.5 text-slate-400" size={16} /></div>
                    </div>
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2 flex items-center gap-2"><Key size={16} className="text-brand-600"/> Gemini API Key</label>
                        <div className="relative"><input type="password" className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-brand-500 outline-none transition font-mono text-sm" placeholder="AIzaSy..." value={sysConfig.geminiApiKey} onChange={e => setSysConfig({...sysConfig, geminiApiKey: e.target.value})} /><Lock className="absolute left-3 top-3.5 text-slate-400" size={16} /></div>
                    </div>
                    <div className="pt-4 border-t border-slate-100 flex justify-end"><button type="submit" disabled={sysConfig.isSaving} className="px-6 py-3 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 transition flex items-center gap-2 disabled:opacity-70"><Save size={18} /> {sysConfig.isSaving ? 'Menyimpan...' : 'Simpan & Sync Konfigurasi'}</button></div>
                </form>
            </div>
        )}
      </div>

      {/* INSPECTION MODAL */}
      {selectedUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[80vh] flex flex-col">
                  <div className="bg-slate-900 p-6 flex justify-between items-start text-white">
                      <div><h3 className="text-xl font-bold flex items-center gap-2"><Shield size={20} className="text-brand-400"/> Inspector: {selectedUser.username}</h3><p className="text-slate-400 text-sm">{selectedUser.email} • ID: {selectedUser.id}</p></div>
                      <button onClick={() => setSelectedUser(null)} className="text-slate-400 hover:text-white"><X size={24}/></button>
                  </div>
                  <div className="p-6 overflow-y-auto custom-scrollbar space-y-6">
                      <div className="grid grid-cols-3 gap-4">
                          <div className="p-4 bg-red-50 rounded-xl border border-red-100 text-center"><p className="text-xs text-red-600 font-bold uppercase">Total Hutang</p><p className="text-lg font-black text-slate-900">{formatCurrency(selectedUser.totalDebt)}</p></div>
                          <div className="p-4 bg-green-50 rounded-xl border border-green-100 text-center"><p className="text-xs text-green-600 font-bold uppercase">Income</p><p className="text-lg font-black text-slate-900">{formatCurrency(selectedUser.totalIncome)}</p></div>
                          <div className="p-4 bg-blue-50 rounded-xl border border-blue-100 text-center"><p className="text-xs text-blue-600 font-bold uppercase">DSR Status</p><p className={`text-lg font-black ${selectedUser.dsr > 50 ? 'text-red-600' : 'text-slate-900'}`}>{selectedUser.dsr.toFixed(1)}%</p></div>
                      </div>
                      <div>
                          <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><TrendingDown size={18}/> Detail Hutang (Realtime)</h4>
                          {inspectLoading ? <div className="text-center py-8"><Loader2 className="animate-spin mx-auto"/> Fetching data...</div> : userDebts.length === 0 ? <p className="text-sm text-slate-400 italic">User ini tidak memiliki data hutang.</p> : (
                              <div className="space-y-2">{userDebts.map(debt => (<div key={debt.id} className="flex justify-between items-center p-3 bg-white border border-slate-200 rounded-lg"><div><p className="font-bold text-slate-900 text-sm">{debt.name}</p><p className="text-xs text-slate-500">{debt.bankName || 'Lending'} • {debt.type}</p></div><div className="text-right"><p className="font-mono font-bold text-sm text-red-600">{formatCurrency(debt.remainingPrincipal)}</p><p className="text-[10px] text-slate-400">Cicilan: {formatCurrency(debt.monthlyPayment)}</p></div></div>))}</div>
                          )}
                      </div>
                      {selectedUser.dsr > 50 && (<div className="bg-amber-50 p-4 rounded-xl border border-amber-200 flex items-start gap-3"><AlertTriangle className="text-amber-600 flex-shrink-0" size={20} /><div><h5 className="font-bold text-amber-800 text-sm">Rekomendasi Admin</h5><p className="text-xs text-amber-700 mt-1">User ini memiliki rasio hutang tinggi.</p></div></div>)}
                  </div>
              </div>
          </div>
      )}

      {/* BANK MODAL */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold text-slate-900">{formData.id ? 'Edit Bank' : 'Tambah Bank Baru'}</h3>
              <button onClick={() => setIsFormOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={24} /></button>
            </div>
            <form onSubmit={handleSaveBank} className="space-y-4">
              <div><label className="block text-sm font-medium text-slate-700 mb-1">Nama Bank</label><input type="text" required className="w-full border border-slate-300 rounded-lg px-4 py-2" value={formData.name || ''} onChange={e => setFormData({...formData, name: e.target.value})} /></div>
              <div className="grid grid-cols-2 gap-4">
                 <div><label className="block text-sm font-medium text-slate-700 mb-1">Tipe Produk</label><select className="w-full border border-slate-300 rounded-lg px-4 py-2" value={formData.type || 'KPR'} onChange={e => setFormData({...formData, type: e.target.value as any})}><option value="KPR">KPR</option><option value="KKB">KKB</option><option value="KTA">KTA</option></select></div>
                 <div><label className="block text-sm font-medium text-slate-700 mb-1">Bunga Promo (%)</label><input type="number" step="0.1" className="w-full border border-slate-300 rounded-lg px-4 py-2" value={formData.promoRate || ''} onChange={e => setFormData({...formData, promoRate: Number(e.target.value)})} /></div>
              </div>
              <div className="pt-4 flex justify-end gap-2"><button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50">Batal</button><button type="submit" disabled={isLoading} className="px-4 py-2 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 disabled:opacity-70">{isLoading ? 'Menyimpan...' : 'Simpan Data'}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
