
import React, { useEffect, useState } from 'react';
import { getConfig, getAllUsers, getUserData } from '../../services/mockDb';
import { formatCurrency } from '../../services/financeUtils';
import { getLogs } from '../../services/activityLogger';
import { LogItem } from '../../types';
import BackendHealthCheck from './BackendHealthCheck'; // IMPORT NEW COMPONENT
import { 
  Users, DollarSign, TrendingUp, AlertTriangle, Database, 
  RefreshCw, Search, CheckCircle2, 
  Terminal, AlertCircle, WifiOff, UserCheck, 
  LayoutDashboard, Fingerprint, Clock, CloudLightning, FileCode, Server, Copy, Check, Code, ScanLine, ArrowDown, ArrowUp
} from 'lucide-react';

interface RealUser {
    id: string;
    username: string;
    email: string;
    role: string;
    status: string;
    last_login?: string;
    total_debt?: number;
    total_income?: number;
    dsr?: number;
}

export default function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<RealUser[]>([]);
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    totalSystemDebt: 0,
    totalSystemIncome: 0,
    riskUsers: 0
  });

  const [lastSynced, setLastSynced] = useState<string>("");
  
  const [diagError, setDiagError] = useState<string | null>(null);

  // LOGS STATE
  const [syncLogs, setSyncLogs] = useState<LogItem[]>([]);
  const [selectedLog, setSelectedLog] = useState<LogItem | null>(null);

  const fetchData = async () => {
      setLoading(true);
      setDiagError(null); 
      
      try {
          const config = getConfig();
          const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
          
          let userData: any[] = [];
          let isCloudData = false;

          // 1. TRY FETCHING REAL USERS FROM CLOUD SQL
          if (baseUrl) {
              try {
                  const controller = new AbortController();
                  const timeoutId = setTimeout(() => controller.abort(), 5000); 

                  const userRes = await fetch(`${baseUrl}/api/admin/users`, { signal: controller.signal });
                  clearTimeout(timeoutId);

                  if (userRes.ok) {
                      userData = await userRes.json();
                      isCloudData = true;
                  } else {
                      throw new Error(`Server returned ${userRes.status}`);
                  }
              } catch (cloudErr: any) {
                  console.warn("Cloud sync failed, falling back to local:", cloudErr.message);
                  setDiagError(cloudErr.name === 'AbortError' ? "Cloud Connection Timed Out" : "Cloud Unreachable: Showing Local Data");
              }
          } else {
              setDiagError("Backend URL Not Configured: Showing Local Data");
          }

          // 2. FALLBACK TO LOCAL MOCK DB IF CLOUD FAILED
          if (!isCloudData) {
              const localUsers = getAllUsers() || [];
              userData = localUsers.map((u: any) => {
                 const data = getUserData(u.id);
                 const totalDebt = data.debts.reduce((a, b) => a + (b.remainingPrincipal || 0), 0);
                 const totalIncome = data.incomes.reduce((a, b) => a + (b.amount || 0), 0);
                 const monthlyObligation = data.debts.reduce((a, b) => a + (b.monthlyPayment || 0), 0);
                 
                 return {
                     ...u,
                     last_login: u.lastLogin, 
                     total_debt: totalDebt,
                     total_income: totalIncome,
                     monthly_obligation: monthlyObligation
                 };
              });
          }
          
          setUsers(userData);
          
          const totalDebt = userData.reduce((acc: number, u: any) => acc + (Number(u.total_debt) || 0), 0);
          const totalIncome = userData.reduce((acc: number, u: any) => acc + (Number(u.total_income) || 0), 0);
          const active = userData.filter((u: any) => u.status === 'active').length;
          const risky = userData.filter((u: any) => {
              const debt = Number(u.monthly_obligation) || 0;
              const inc = Number(u.total_income) || 1; 
              const dsr = (debt / inc) * 100;
              return dsr > 50;
          }).length;

          setStats({
              totalUsers: userData.length,
              activeUsers: active,
              totalSystemDebt: totalDebt,
              totalSystemIncome: totalIncome,
              riskUsers: risky
          });

          setLastSynced(new Date().toLocaleTimeString());
          
      } catch (e: any) {
          console.error("Dashboard Fatal Error:", e.message);
          setDiagError(`Fatal: ${e.message}`);
      } finally {
          setLoading(false);
      }
  };

  useEffect(() => {
      const interval = setInterval(() => {
          const logs = getLogs();
          const sysLogs = logs.filter(l => l.category === 'System' && (l.action.includes('DB Read') || l.action.includes('DB Write')));
          setSyncLogs(sysLogs);
      }, 3000);
      return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="space-y-6">
      
      {/* 1. TOP STATS ROW */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
                <LayoutDashboard className="text-brand-600" size={32} />
                Admin Cockpit <span className="text-brand-600">V15.3</span>
            </h2>
            <p className="text-slate-500 text-sm flex items-center gap-2 mt-1">
                <CloudLightning size={14} className={diagError ? "text-slate-400" : "text-amber-500"} /> 
                {diagError ? 'Local Mode Active' : 'Connected to Cloud SQL'} • Last Sync: {lastSynced || 'Never'}
            </p>
          </div>
          <div className="flex gap-2">
             <button onClick={fetchData} className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-2 hover:bg-slate-50 transition shadow-sm">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Refresh Data
             </button>
             <span className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${diagError ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                <div className={`w-2 h-2 rounded-full ${diagError ? 'bg-amber-500 animate-pulse' : 'bg-green-500'}`}></div>
                {diagError ? 'Using Local DB' : 'Cloud Connected'}
             </span>
          </div>
      </div>

      {/* 2. CORE STATS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between hover:border-brand-300 transition group">
              <div className="flex justify-between items-start">
                  <div>
                      <p className="text-xs text-slate-500 uppercase font-bold tracking-wider">Total Users</p>
                      <h3 className="text-3xl font-black text-slate-900 mt-1">{stats.totalUsers}</h3>
                  </div>
                  <div className="p-3 bg-blue-50 text-blue-600 rounded-xl group-hover:scale-110 transition"><Users size={24}/></div>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[10px] font-bold text-green-600 bg-green-50 px-2 py-1 rounded-lg w-fit">
                  <UserCheck size={12} /> {stats.activeUsers} Active Accounts
              </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between hover:border-red-300 transition group">
              <div className="flex justify-between items-start">
                  <div>
                      <p className="text-xs text-slate-500 uppercase font-bold tracking-wider">System Debt</p>
                      <h3 className="text-3xl font-black text-slate-900 mt-1">{formatCurrency(stats.totalSystemDebt)}</h3>
                  </div>
                  <div className="p-3 bg-red-50 text-red-600 rounded-xl group-hover:scale-110 transition"><TrendingUp size={24}/></div>
              </div>
              <div className="mt-3 text-[10px] text-slate-400 font-medium">
                  Aggregate Liabilities
              </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between hover:border-green-300 transition group">
              <div className="flex justify-between items-start">
                  <div>
                      <p className="text-xs text-slate-500 uppercase font-bold tracking-wider">System Cashflow</p>
                      <h3 className="text-3xl font-black text-slate-900 mt-1">{formatCurrency(stats.totalSystemIncome)}</h3>
                  </div>
                  <div className="p-3 bg-green-50 text-green-600 rounded-xl group-hover:scale-110 transition"><DollarSign size={24}/></div>
              </div>
              <div className="mt-3 text-[10px] text-slate-400 font-medium">
                  Monthly Reported Income
              </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between hover:border-orange-300 transition group">
              <div className="flex justify-between items-start">
                  <div>
                      <p className="text-xs text-slate-500 uppercase font-bold tracking-wider">Risk Profile</p>
                      <h3 className="text-3xl font-black text-slate-900 mt-1">{stats.riskUsers}</h3>
                  </div>
                  <div className="p-3 bg-orange-50 text-orange-600 rounded-xl group-hover:scale-110 transition"><AlertTriangle size={24}/></div>
              </div>
              <div className="mt-3 text-[10px] text-red-500 font-bold flex items-center gap-1">
                  <Fingerprint size={12}/> DSR > 50% Threshold
              </div>
          </div>
      </div>

      {/* 3. DIAGNOSTICS & LOGS ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[400px]">
          
          {/* NEW COMPONENT: BACKEND HEALTH CHECK */}
          <BackendHealthCheck />

          {/* LIVE LOGS */}
          <div className="bg-black rounded-2xl border border-slate-800 shadow-xl overflow-hidden flex flex-col">
              <div className="p-3 border-b border-slate-800 bg-slate-950 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                      <Terminal size={16} className="text-green-500 animate-pulse" />
                      <h3 className="font-bold text-xs text-green-400 font-mono">LIVE SYNC STREAM</h3>
                  </div>
              </div>
              
              <div className="flex-1 flex overflow-hidden">
                  {/* LIST */}
                  <div className="w-1/3 border-r border-slate-800 overflow-y-auto custom-scrollbar bg-slate-900/50">
                      {syncLogs.length === 0 ? (
                          <div className="p-8 text-center text-slate-600 text-xs font-mono">No sync traffic...</div>
                      ) : (
                          syncLogs.map(log => (
                              <div 
                                key={log.id} 
                                onClick={() => setSelectedLog(log)}
                                className={`p-3 border-b border-slate-800 cursor-pointer hover:bg-slate-800 transition ${selectedLog?.id === log.id ? 'bg-slate-800' : ''}`}
                              >
                                  <div className="flex justify-between items-center mb-1">
                                      <span className={`text-[9px] font-bold px-1 py-0.5 rounded uppercase ${log.action.includes('Write') ? 'bg-blue-900 text-blue-300' : 'bg-green-900 text-green-300'}`}>
                                          {log.action.includes('Write') ? 'PUSH' : 'PULL'}
                                      </span>
                                      <span className="text-[9px] text-slate-500 font-mono">{new Date(log.timestamp).toLocaleTimeString()}</span>
                                  </div>
                                  <div className="text-[10px] text-slate-300 font-mono truncate">
                                      User: {log.username}
                                  </div>
                              </div>
                          ))
                      )}
                  </div>
                  
                  {/* DETAILS */}
                  <div className="w-2/3 bg-black p-4 overflow-auto custom-scrollbar">
                      {selectedLog ? (
                          <div className="font-mono text-xs">
                              <div className="mb-2 pb-2 border-b border-slate-800">
                                  <span className="text-slate-500 block mb-1">ID: {selectedLog.id}</span>
                                  <span className="text-white font-bold">{selectedLog.action}</span>
                              </div>
                              <div className="text-green-400 whitespace-pre-wrap">
                                  {selectedLog.details}
                              </div>
                          </div>
                      ) : (
                          <div className="h-full flex items-center justify-center text-slate-600 text-xs italic text-center px-4">
                              Select log entry to inspect payload.
                          </div>
                      )}
                  </div>
              </div>
          </div>
      </div>
    </div>
  );
}
