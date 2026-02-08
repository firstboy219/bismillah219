
import React, { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { ShieldCheck, Database, LogOut, Users, Settings, Briefcase, Server, Code, Rocket, RefreshCw, Wifi, WifiOff, History, LayoutDashboard, Terminal, Workflow, Ticket, ArrowLeftRight, Bot } from 'lucide-react';
import { getConfig } from '../services/mockDb';

const SidebarItem = ({ to, icon: Icon, label }: { to: string, icon: any, label: string }) => {
  return (
    <NavLink 
      to={to} 
      end
      className={({ isActive }) => `flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 ${
        isActive 
          ? 'bg-slate-800 text-white shadow-md' 
          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
      }`}
    >
      <Icon size={20} />
      <span className="font-medium text-sm">{label}</span>
    </NavLink>
  );
};

export default function AdminLayout({ onLogout }: { onLogout: () => void }) {
  const [serverStatus, setServerStatus] = useState<'online' | 'offline' | 'checking'>('checking');
  
  const checkServerStatus = async () => {
    setServerStatus('checking');
    try {
      const config = getConfig();
      const baseUrl = config.backendUrl?.replace(/\/$/, '') || '';
      const url = `${baseUrl}/api/health`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (res.ok) setServerStatus('online');
      else setServerStatus('offline');
    } catch (e) {
      setServerStatus('offline');
    }
  };

  useEffect(() => {
    checkServerStatus();
    const interval = setInterval(checkServerStatus, 30000); // Check every 30s
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex h-screen bg-slate-900 text-slate-100 overflow-hidden">
      
      {/* Sidebar */}
      <aside className="w-64 bg-slate-950 border-r border-slate-800 flex flex-col">
        <div className="h-16 flex items-center px-6 border-b border-slate-800">
          <div className="flex items-center gap-2 text-white">
            <ShieldCheck className="h-8 w-8 text-brand-500" />
            <div>
              <h1 className="font-bold text-xl tracking-tight">Paydone Admin</h1>
            </div>
          </div>
        </div>

        {/* Server Status Monitor */}
        <div className="px-6 py-4 border-b border-slate-900">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 uppercase">Server Status</span>
            <button onClick={checkServerStatus} className="text-slate-500 hover:text-white transition">
              <RefreshCw size={12} className={serverStatus === 'checking' ? 'animate-spin' : ''} />
            </button>
          </div>
          <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium ${
            serverStatus === 'online' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 
            serverStatus === 'offline' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 
            'bg-slate-800 text-slate-400'
          }`}>
             {serverStatus === 'online' ? <Wifi size={16} /> : <WifiOff size={16} />}
             <span>{serverStatus === 'online' ? 'Cloud Connected' : 'Local Only / Disconnected'}</span>
          </div>
          {serverStatus === 'offline' && (
             <p className="text-[10px] text-red-400 mt-1 pl-1">Data saved to Local Storage.</p>
          )}
        </div>

        <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto">
          <SidebarItem to="/admin" icon={LayoutDashboard} label="Command Center" />
          <SidebarItem to="/admin/qa" icon={Terminal} label="QA Analyst" />
          <SidebarItem to="/admin/ba" icon={Workflow} label="BA Analyst" />
          <SidebarItem to="/admin/tickets" icon={Ticket} label="Tickets" />
          
          <div className="px-4 mt-4 mb-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Configuration</div>
          <SidebarItem to="/admin/ai-center" icon={Bot} label="AI Agent Center" />
          <SidebarItem to="/admin/settings" icon={Settings} label="Global Settings" />

          <div className="px-4 mt-4 mb-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Management</div>
          <SidebarItem to="/admin/master" icon={Briefcase} label="Master Data & Users" />
          
          <div className="px-4 mt-6 mb-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">System</div>
          <SidebarItem to="/admin/database" icon={Database} label="Database Sync" />
          <SidebarItem to="/admin/compare" icon={ArrowLeftRight} label="Server Compare" />
          <SidebarItem to="/admin/logs" icon={History} label="Activity Logs" />
          
          <div className="px-4 mt-6 mb-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">DevOps</div>
          <SidebarItem to="/admin/developer" icon={Rocket} label="Cloud Deployment" />
        </nav>

        <div className="p-4 border-t border-slate-800">
          <button 
            onClick={onLogout}
            className="flex items-center gap-3 w-full px-4 py-2 text-slate-400 hover:text-red-400 hover:bg-slate-900 rounded-lg transition"
          >
            <LogOut size={20} />
            <span className="font-medium text-sm">Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden bg-slate-100">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 shadow-sm">
          <h2 className="text-slate-900 font-semibold">Administrator Dashboard</h2>
          <div className="h-8 w-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
            AD
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
