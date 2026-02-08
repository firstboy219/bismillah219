
import React, { useState, useEffect } from 'react';
import { getDB, exportDBToJson, importDBFromJson, DBSchema, getConfig, saveConfig } from '../../services/mockDb';
import { Database, Download, Upload, Search, RefreshCw, CloudLightning, Check, AlertTriangle, Server, Save, FileCode, Copy, ChevronDown, ChevronUp, ScanLine, Info, CheckCircle, Wand2, FlaskConical, Terminal, Settings } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

export default function DatabaseManager() {
  const [dbData, setDbData] = useState<DBSchema | null>(null);
  const [activeTab, setActiveTab] = useState<'local' | 'cloud'>('local');
  const [activeCollection, setActiveCollection] = useState<keyof DBSchema>('debts');
  const [filterQuery, setFilterQuery] = useState('');
  const [filteredData, setFilteredData] = useState<any[]>([]);
  
  const navigate = useNavigate();

  const [sqlConfig, setSqlConfig] = useState({
    backendUrl: '',
    gcpSqlInstance: '',
    dbUser: '',
    dbPass: '',
    dbName: ''
  });
  
  const [isSyncing, setIsSyncing] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'success' | 'error'>('unknown');
  const [statusMessage, setStatusMessage] = useState('');
  const [showSchema, setShowSchema] = useState(false);
  const [schemaCopied, setSchemaCopied] = useState(false);
  const [generatedSchemaScript, setGeneratedSchemaScript] = useState('');

  // Schema Audit State
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<{ status: 'synced'|'drift', details: string[], tables: any, fixScript: string } | null>(null);

  // --- HELPER: SQL TYPE INFERENCE ---
  const mapTypeToSQL = (val: any): string => {
      if (typeof val === 'number') return 'NUMERIC';
      if (typeof val === 'boolean') return 'BOOLEAN';
      if (typeof val === 'object') return 'JSONB'; // Arrays/Objects -> JSONB
      // Date detection (ISO String)
      if (typeof val === 'string' && val.match(/^\d{4}-\d{2}-\d{2}/)) return 'DATE';
      return 'VARCHAR(255)';
  };

  const camelToSnake = (str: string) => str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

  const refreshData = () => {
    const data = getDB();
    setDbData(data);
    setSqlConfig({
      backendUrl: data.config.backendUrl || '',
      gcpSqlInstance: data.config.gcpSqlInstance || '',
      dbUser: data.config.dbUser || 'postgres',
      dbPass: data.config.dbPass || '',
      dbName: data.config.dbName || 'paydone_db'
    });
    // Generate initial static schema based on local data
    generateSQLFromLocalData(data);
  };

  useEffect(() => { refreshData(); }, []);

  useEffect(() => {
    if (dbData && dbData[activeCollection]) {
      let data = dbData[activeCollection] as any[];
      if (activeCollection === 'allocations' && !Array.isArray(data)) { data = Object.values(data).flat(); }
      if (filterQuery) {
        try { data = data.filter(item => JSON.stringify(item).toLowerCase().includes(filterQuery.toLowerCase())); } catch (e) {}
      }
      setFilteredData(data);
    }
  }, [dbData, activeCollection, filterQuery]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (importDBFromJson(event.target?.result as string)) { alert('Database restored!'); refreshData(); }
      else { alert('Invalid JSON.'); }
    };
    reader.readAsText(file);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    saveConfig({ backendUrl: sqlConfig.backendUrl, gcpSqlInstance: sqlConfig.gcpSqlInstance, dbUser: sqlConfig.dbUser, dbPass: sqlConfig.dbPass, dbName: sqlConfig.dbName });
    alert("Konfigurasi Database Disimpan!");
  };

  // --- SMART SCHEMA GENERATOR (Full Create Script) ---
  const generateSQLFromLocalData = (currentDB: DBSchema) => {
      let sql = "-- FULL SCHEMA BASED ON LOCAL DATA --\n\n";

      const collections: { key: keyof DBSchema, table: string }[] = [
          { key: 'users', table: 'users' },
          { key: 'debts', table: 'debts' },
          { key: 'debtInstallments', table: 'debt_installments' },
          { key: 'incomes', table: 'incomes' },
          { key: 'dailyExpenses', table: 'daily_expenses' },
          { key: 'tasks', table: 'tasks' },
          { key: 'paymentRecords', table: 'payment_records' },
          { key: 'sinkingFunds', table: 'sinking_funds' }
      ];

      collections.forEach(({ key, table }) => {
          const data = currentDB[key] as any[];
          if (!Array.isArray(data) || data.length === 0) {
              sql += `-- Table ${table} (No local data to infer structure)\n`;
              return;
          }

          const sample = data[0];
          const columns = Object.keys(sample).map(k => {
              const colName = camelToSnake(k);
              const type = mapTypeToSQL(sample[k]);
              
              let constraints = "";
              if (k === 'id') constraints = "PRIMARY KEY";
              
              return `    ${colName} ${type} ${constraints}`;
          });

          sql += `CREATE TABLE IF NOT EXISTS ${table} (\n${columns.join(',\n')}\n);\n\n`;
      });

      sql += `CREATE TABLE IF NOT EXISTS sync_data (\n    id SERIAL PRIMARY KEY,\n    collection_name VARCHAR(50),\n    data JSONB,\n    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);`;

      setGeneratedSchemaScript(sql);
  };

  const handleRegenerateSchema = () => {
      const db = getDB();
      generateSQLFromLocalData(db);
      setShowSchema(true);
      alert("Schema SQL berhasil diperbarui berdasarkan struktur data lokal saat ini!");
  };

  const handleCopySchema = () => {
      navigator.clipboard.writeText(generatedSchemaScript);
      setSchemaCopied(true);
      setTimeout(() => setSchemaCopied(false), 2000);
  };

  const handleCopyFixScript = () => {
      if (auditResult?.fixScript) {
          navigator.clipboard.writeText(auditResult.fixScript);
          alert("Fix Query Copied!");
      }
  };

  const handleSyncToCloud = async () => {
    if (!window.confirm("Overwrite Cloud SQL with Local Data?")) return;
    setIsSyncing(true); setStatusMessage('Preparing...');
    try {
      const db = getDB();
      const baseUrl = sqlConfig.backendUrl.replace(/\/$/, '');
      const payload = {
          users: db.users,
          debts: db.debts,
          debtInstallments: db.debtInstallments,
          incomes: db.incomes,
          tasks: db.tasks,
          dailyExpenses: db.dailyExpenses,
          paymentRecords: db.paymentRecords,
          sinkingFunds: db.sinkingFunds
      };
      
      const adminId = localStorage.getItem('paydone_active_user') || 'admin';
      const token = localStorage.getItem('paydone_session_token') || '';

      const response = await fetch(`${baseUrl}/api/sync`, { 
          method: 'POST', 
          headers: { 
              'Content-Type': 'application/json',
              'x-user-id': adminId,
              'x-session-token': token
          }, 
          body: JSON.stringify(payload) 
      });
      const result = await response.json();
      if (response.ok) { setConnectionStatus('success'); setStatusMessage(result.message); alert("Sync Success!"); }
      else { throw new Error(result.error); }
    } catch (error: any) { setConnectionStatus('error'); setStatusMessage(error.message); } finally { setIsSyncing(false); }
  };

  const handleSeedCloud = async () => {
    if (!window.confirm("WARNING: Ini akan mengisi Cloud SQL dengan data dummy. Lanjutkan?")) return;
    setIsSyncing(true);
    setStatusMessage('Seeding Dummy Data...');
    try {
        const baseUrl = sqlConfig.backendUrl.replace(/\/$/, '');
        if (!baseUrl) throw new Error("Backend URL belum disetting.");

        const token = localStorage.getItem('paydone_session_token') || `sess-${Date.now()}-seed`;
        const adminId = localStorage.getItem('paydone_active_user') || 'u_admin';

        // DYNAMIC SEEDING: Use the current admin ID to prevent mismatch errors
        const seedPayload = {
            users: [{ 
                id: adminId, 
                username: 'admin', 
                email: 'admin@paydone.id', 
                role: 'admin', 
                status: 'active', 
                password: '123', 
                createdAt: new Date().toISOString(),
                sessionToken: token, // Important for login persistence
                lastLogin: new Date().toISOString()
            }],
            debts: [{ 
                id: `d-${Date.now()}`, 
                userId: adminId, 
                name: 'KPR Seeding Test', 
                type: 'KPR', 
                originalPrincipal: 500000000, 
                totalLiability: 750000000, 
                monthlyPayment: 3500000, 
                remainingPrincipal: 480000000, 
                interestRate: 8.5, 
                startDate: '2023-01-01', 
                endDate: '2038-01-01', 
                dueDate: 5, 
                bankName: 'BCA',
                interestStrategy: 'FIXED',
                stepUpSchedule: [] 
            }]
        };

        const res = await fetch(`${baseUrl}/api/sync`, { 
            method: 'POST', 
            headers: { 
                'Content-Type': 'application/json',
                'x-user-id': adminId,
                'x-session-token': token
            }, 
            body: JSON.stringify(seedPayload) 
        });
        
        if (res.ok) { 
            setConnectionStatus('success'); 
            setStatusMessage('Seeding Complete!'); 
            alert("Database seeded successfully!"); 
        } else { 
            // Better Error Handling for 403/500
            const text = await res.text();
            let errMsg = text;
            try {
                const json = JSON.parse(text);
                errMsg = json.error || text;
            } catch (e) {}
            
            throw new Error(`Server Error ${res.status}: ${errMsg}`);
        }
    } catch (e: any) { 
        console.error("Seed Error:", e);
        setConnectionStatus('error'); 
        setStatusMessage(e.message); 
        alert("Gagal Seeding: " + e.message); 
    } finally { 
        setIsSyncing(false); 
    }
  };

  // --- SMART AUDIT LOGIC (FIXED) ---
  const handleAuditSchema = async () => {
      setIsAuditing(true);
      setAuditResult(null);
      try {
          let targetUrl = sqlConfig.backendUrl ? sqlConfig.backendUrl.replace(/\/$/, '') : '';
          
          if (!targetUrl || targetUrl.includes('localhost')) {
              // NO HARDCODED FALLBACK: Direct user to config
              const confirmNav = confirm("Backend URL belum dikonfigurasi dengan benar (Missing or Localhost). \n\nSilakan atur URL Backend Server di menu Master Data -> System Configuration.\n\nKlik OK untuk menuju ke sana.");
              if (confirmNav) {
                  navigate('/admin/master');
              }
              setIsAuditing(false);
              return;
          }

          const response = await fetch(`${targetUrl}/api/diagnostics`); 
          if (!response.ok) throw new Error("Failed to fetch schema from server.");
          
          const data = await response.json();
          const liveSchema = data.schema; 
          
          const missingTables: string[] = [];
          let fixScript = "-- AUTO-GENERATED FIX SCRIPT --\n\n";
          
          const collections: { key: keyof DBSchema, table: string }[] = [
              { key: 'users', table: 'users' },
              { key: 'debts', table: 'debts' },
              { key: 'debtInstallments', table: 'debt_installments' },
              { key: 'incomes', table: 'incomes' },
              { key: 'dailyExpenses', table: 'daily_expenses' },
              { key: 'tasks', table: 'tasks' },
              { key: 'paymentRecords', table: 'payment_records' },
              { key: 'sinkingFunds', table: 'sinking_funds' }
          ];

          const currentDB = getDB();

          collections.forEach(({ key, table }) => {
              const localRows = currentDB[key] as any[];
              if (!Array.isArray(localRows) || localRows.length === 0) return;
              const sample = localRows[0];

              if (!liveSchema[table]) {
                  missingTables.push(`MISSING TABLE: ${table}`);
                  // Create Table Script
                  const columns = Object.keys(sample).map(k => {
                      const colName = camelToSnake(k);
                      const type = mapTypeToSQL(sample[k]);
                      const constraints = k === 'id' ? "PRIMARY KEY" : "";
                      return `    ${colName} ${type} ${constraints}`;
                  });
                  fixScript += `CREATE TABLE IF NOT EXISTS ${table} (\n${columns.join(',\n')}\n);\n\n`;
              } else {
                  const liveCols = liveSchema[table]; 
                  
                  Object.keys(sample).forEach(k => {
                      const expectedName = camelToSnake(k);
                      const match = liveCols.find((c: any) => {
                          const cName = typeof c === 'string' ? c : c.name;
                          return cName === expectedName;
                      });

                      if (!match) {
                          missingTables.push(`MISSING COLUMN: ${table}.${expectedName}`);
                          const type = mapTypeToSQL(sample[k]);
                          fixScript += `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${expectedName} ${type};\n`;
                      }
                  });
              }
          });

          setAuditResult({
              status: missingTables.length === 0 ? 'synced' : 'drift',
              details: missingTables,
              tables: liveSchema,
              fixScript: missingTables.length === 0 ? '' : fixScript
          });

      } catch (e: any) {
          alert("Audit Failed: " + e.message);
      } finally {
          setIsAuditing(false);
      }
  };

  if (!dbData) return <div>Loading...</div>;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div><h2 className="text-2xl font-bold text-slate-900">Database Manager</h2><p className="text-slate-500 text-sm">Local Storage Inspector & SQL Sync Config</p></div>
        <div className="flex gap-2">
           <button onClick={refreshData} className="p-2 bg-white border rounded-lg"><RefreshCw size={18} /></button>
           <button onClick={exportDBToJson} className="flex gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg"><Download size={18} /> Backup JSON</button>
        </div>
      </div>

      <div className="flex border-b bg-white px-2 rounded-t-xl">
        <button onClick={() => setActiveTab('local')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'local' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Local Data Inspector</button>
        <button onClick={() => setActiveTab('cloud')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'cloud' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Cloud SQL Setup</button>
      </div>

      {activeTab === 'local' ? (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 bg-white rounded-xl border shadow-sm h-fit">
             <div className="p-4 border-b bg-slate-50 font-semibold">Collections</div>
             <div className="p-2 space-y-1">
               {(Object.keys(dbData) as Array<keyof DBSchema>).map(key => (
                 <button key={key} onClick={() => setActiveCollection(key)} className={`w-full text-left px-4 py-2 rounded-lg text-sm font-medium ${activeCollection === key ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                   <div className="flex justify-between"><span>{key}</span><span className="bg-slate-200 px-2 rounded-full text-xs">{Array.isArray(dbData[key]) ? (dbData[key] as any[]).length : 'Obj'}</span></div>
                 </button>
               ))}
             </div>
             <div className="p-4 border-t mt-4"><label className="flex gap-2 cursor-pointer"><Upload size={14} /> Restore<input type="file" className="hidden" accept=".json" onChange={handleFileUpload} /></label></div>
          </div>
          <div className="lg:col-span-3 space-y-4">
             <div className="bg-white rounded-xl border p-4 flex gap-4"><Search size={20} className="text-slate-400"/><input type="text" placeholder="Filter..." className="flex-1 outline-none" value={filterQuery} onChange={(e) => setFilterQuery(e.target.value)}/></div>
             <div className="bg-slate-900 rounded-xl border shadow-sm h-[500px] flex flex-col"><div className="p-2 bg-slate-950 text-slate-400 text-xs font-mono">view.json</div><div className="flex-1 overflow-auto p-4"><pre className="text-green-400 font-mono text-xs">{JSON.stringify(activeCollection === 'config' ? dbData.config : filteredData, null, 2)}</pre></div></div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
           <div className="bg-white rounded-xl border p-6 h-fit">
              <h3 className="font-bold mb-4 flex gap-2"><Server size={18}/> Cloud Connection</h3>
              <form onSubmit={handleSaveConfig} className="space-y-4">
                 <input type="text" className="w-full border p-2 rounded" value={sqlConfig.backendUrl} onChange={e => setSqlConfig({...sqlConfig, backendUrl: e.target.value})} placeholder="Backend URL" />
                 <input type="text" className="w-full border p-2 rounded" value={sqlConfig.gcpSqlInstance} onChange={e => setSqlConfig({...sqlConfig, gcpSqlInstance: e.target.value})} placeholder="Instance Name" />
                 <div className="grid grid-cols-2 gap-4"><input type="text" className="border p-2 rounded" value={sqlConfig.dbUser} onChange={e=>setSqlConfig({...sqlConfig,dbUser:e.target.value})} placeholder="User"/><input type="text" className="border p-2 rounded" value={sqlConfig.dbName} onChange={e=>setSqlConfig({...sqlConfig,dbName:e.target.value})} placeholder="DB Name"/></div>
                 <input type="password" className="w-full border p-2 rounded" value={sqlConfig.dbPass} onChange={e => setSqlConfig({...sqlConfig, dbPass: e.target.value})} placeholder="Password" />
                 <button type="submit" className="w-full bg-slate-900 text-white p-2 rounded flex justify-center gap-2"><Save size={16}/> Save Config</button>
              </form>
           </div>
           
           <div className="space-y-6">
              
              {/* SMART SCHEMA AUDIT WIDGET */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-6">
                 <div className="flex justify-between items-start mb-4">
                     <div>
                         <h3 className="font-bold text-slate-900 flex items-center gap-2"><ScanLine size={18} className="text-purple-600"/> Smart Schema Audit (V45+)</h3>
                         <p className="text-xs text-slate-500 mt-1">Smart Match: CamelCase → SnakeCase | JSON → TEXT Tolerant.</p>
                     </div>
                     <button onClick={handleAuditSchema} disabled={isAuditing} className="px-3 py-1.5 bg-white border shadow-sm rounded-lg text-xs font-bold hover:bg-purple-50 transition flex gap-2 items-center">
                         {isAuditing ? <RefreshCw className="animate-spin" size={14}/> : <Check size={14}/>}
                         Audit Now
                     </button>
                 </div>

                 {auditResult ? (
                     <div className={`p-4 rounded-lg border ${auditResult.status === 'synced' ? 'bg-green-100 border-green-200' : 'bg-red-50 border-red-200'}`}>
                         <div className="flex items-center gap-2 font-bold mb-2">
                             {auditResult.status === 'synced' ? <CheckCircle size={18} className="text-green-600"/> : <AlertTriangle size={18} className="text-red-600"/>}
                             <span className={auditResult.status === 'synced' ? 'text-green-800' : 'text-red-800'}>
                                 {auditResult.status === 'synced' ? 'Schema Synced' : 'Drift Detected!'}
                             </span>
                         </div>
                         {auditResult.details.length > 0 ? (
                             <div className="space-y-3">
                                 <ul className="text-xs text-red-700 list-disc ml-4 space-y-1 font-mono">
                                     {auditResult.details.map((d, i) => <li key={i}>{d}</li>)}
                                 </ul>
                                 
                                 {/* AUTO GENERATED FIX SCRIPT BOX */}
                                 {auditResult.fixScript && (
                                     <div className="bg-slate-900 rounded-lg p-3 mt-3 border border-slate-700 relative group">
                                         <div className="absolute top-2 right-2">
                                             <button onClick={handleCopyFixScript} className="p-1 bg-white/20 text-white rounded hover:bg-white/30 text-[10px] flex items-center gap-1">
                                                 <Copy size={12}/> Copy Fix
                                             </button>
                                         </div>
                                         <div className="flex items-center gap-2 text-xs text-green-400 font-bold mb-2">
                                             <Terminal size={14}/> SQL Repair Script
                                         </div>
                                         <pre className="text-[10px] text-slate-300 font-mono overflow-auto max-h-40 whitespace-pre-wrap">
                                             {auditResult.fixScript}
                                         </pre>
                                     </div>
                                 )}
                             </div>
                         ) : (
                             <p className="text-xs text-green-700">All tables and columns matched the frontend definition.</p>
                         )}
                         {auditResult.status === 'drift' && (
                             <div className="mt-3 pt-3 border-t border-red-200">
                                 <p className="text-[10px] text-red-700 mb-2">Copy the script above and run it in your Cloud SQL console or Developer Tools to sync the DB.</p>
                                 <Link to="/admin/developer" className="text-xs bg-red-600 text-white px-3 py-1.5 rounded font-bold hover:bg-red-700 inline-block">Go to Developer Console</Link>
                             </div>
                         )}
                     </div>
                 ) : (
                     <div className="text-center py-6 text-slate-400 text-xs border-2 border-dashed border-slate-200 rounded-lg">
                         Click "Audit Now" to verify DB integrity against Frontend.
                     </div>
                 )}
              </div>

              {/* GENERATED SCHEMA VIEWER */}
              <div className="bg-white rounded-xl border overflow-hidden">
                 <div className="w-full p-4 flex justify-between items-center bg-slate-50 font-bold text-slate-800">
                     <div className="flex gap-2 items-center"><FileCode size={18}/><span>Full DB Definition</span></div>
                     <div className="flex gap-2">
                         <button onClick={handleRegenerateSchema} className="text-xs flex items-center gap-1 bg-brand-50 text-brand-600 px-3 py-1 rounded border border-brand-200 hover:bg-brand-100 transition">
                             <Wand2 size={14}/> Update from Local
                         </button>
                         <button onClick={() => setShowSchema(!showSchema)} className="p-1 hover:bg-slate-200 rounded">
                             {showSchema ? <ChevronUp size={18}/> : <ChevronDown size={18}/>}
                         </button>
                     </div>
                 </div>
                 {showSchema && (
                     <div className="border-t">
                         <div className="bg-slate-900 p-4 max-h-[300px] overflow-auto">
                             <pre className="text-xs text-blue-300 font-mono">{generatedSchemaScript || '-- Click "Update from Local" to generate script --'}</pre>
                         </div>
                         <div className="p-2 bg-slate-100 flex justify-end">
                             <button onClick={handleCopySchema} className="text-xs border p-2 bg-white rounded flex gap-1 items-center hover:bg-slate-50 shadow-sm">
                                 {schemaCopied ? <Check size={14}/> : <Copy size={14}/>} {schemaCopied ? 'Copied' : 'Copy Script'}
                             </button>
                         </div>
                     </div>
                 )}
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white rounded-xl border p-6 relative overflow-hidden group">
                      <div className="absolute top-0 right-0 p-4 opacity-10 text-brand-600 group-hover:scale-110 transition"><CloudLightning size={80}/></div>
                      <h3 className="font-bold mb-2">Sync Local to Cloud</h3>
                      <button onClick={handleSyncToCloud} disabled={isSyncing} className="w-full bg-brand-600 text-white py-3 rounded-xl shadow flex justify-center gap-2 hover:bg-brand-700 transition">
                          {isSyncing ? <RefreshCw className="animate-spin"/> : <CloudLightning/>} Sync Now
                      </button>
                  </div>

                  <div className="bg-white rounded-xl border p-6 relative overflow-hidden group border-indigo-200">
                      <div className="absolute top-0 right-0 p-4 opacity-10 text-indigo-600 group-hover:scale-110 transition"><FlaskConical size={80}/></div>
                      <h3 className="font-bold mb-2 text-indigo-900">Setup Awal (Dummy)</h3>
                      <button onClick={handleSeedCloud} disabled={isSyncing} className="w-full bg-indigo-600 text-white py-3 rounded-xl shadow flex justify-center gap-2 hover:bg-indigo-700 transition">
                          {isSyncing ? <RefreshCw className="animate-spin"/> : <Database/>} Seed Cloud DB
                      </button>
                  </div>
              </div>

              {statusMessage && <div className="p-4 rounded border bg-slate-900 text-green-400 text-xs font-mono">{statusMessage}</div>}
           </div>
        </div>
      )}
    </div>
  );
}
