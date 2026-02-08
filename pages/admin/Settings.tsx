
import React, { useState, useEffect } from 'react';
import { getConfig, saveConfig } from '../../services/mockDb';
import { Save, Key, Globe, Cloud, Server, Palette, Type, Layout, Smartphone, MessageSquare, Edit3, Megaphone, BrainCircuit, Calculator, ShieldAlert, Percent, Activity, Workflow, ArrowRight, Clock, ToggleLeft, ToggleRight, Scale, Cpu } from 'lucide-react';
import { themePresets, ThemeConfig } from '../../services/themeService';
import { useTranslation } from '../../services/translationService';
import { SystemRules, AdvancedConfig } from '../../types';

export default function AdminSettings() {
  const { t, updateTranslations, translations } = useTranslation();
  const [activeTab, setActiveTab] = useState('flow'); // Start on new tab for demo
  const [config, setConfig] = useState<any>({});
  const [showSuccess, setShowSuccess] = useState(false);
  
  // Rule Editor State
  const [rules, setRules] = useState<SystemRules>({
      provisionRate: 1, adminFeeKPR: 500000, adminFeeNonKPR: 250000, insuranceRateKPR: 2.5, insuranceRateNonKPR: 1.5,
      notaryFeeKPR: 1, notaryFeeNonKPR: 0.5, benchmarkRateKPR: 7.5, benchmarkRateKKB: 5, benchmarkRateKTA: 11, benchmarkRateCC: 20,
      refinanceGapThreshold: 2, minPrincipalForRefinance: 50000000, dsrSafeLimit: 30, dsrWarningLimit: 45, anomalyPercentThreshold: 40, anomalyMinAmount: 500000
  });

  // NEW: Advanced Flow Config
  const [advConfig, setAdvConfig] = useState<AdvancedConfig>({
      syncDebounceMs: 2000, syncRetryAttempts: 3, syncStrategy: 'background',
      defaultRecurringMonths: 12, smartSplitNeeds: 50, smartSplitWants: 30, smartSplitDebt: 20,
      runwayAssumption: 0, healthScoreWeightDSR: 60, healthScoreWeightSavings: 40,
      aiThinkingSpeed: 800, incomeProjectionHorizon: 120
  });

  // Translation Editor State
  const [editLang, setEditLang] = useState<'id'|'en'>('id');
  const [editDict, setEditDict] = useState<any>({});

  useEffect(() => {
    const saved = getConfig();
    setConfig(saved);
    if (saved.systemRules) setRules(saved.systemRules);
    if (saved.advancedConfig) setAdvConfig(saved.advancedConfig);
    setEditDict(translations[editLang] || {});
  }, [editLang, translations]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveConfig({ ...config, systemRules: rules, advancedConfig: advConfig });
    
    if (config.currentThemePreset) {
       window.location.reload(); 
    }
    
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 3000);
  };

  const handleSaveDictionary = () => {
      updateTranslations(editLang, editDict);
      alert("Dictionary Updated!");
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Settings</h2>
        <p className="text-slate-500 text-sm">System Configuration & Global Control.</p>
      </div>

      <div className="flex border-b border-slate-200 overflow-x-auto">
        <button onClick={() => setActiveTab('flow')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'flow' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Logic & Flows</button>
        <button onClick={() => setActiveTab('rules')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'rules' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Financial Rules</button>
        <button onClick={() => setActiveTab('system')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'system' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>System</button>
        <button onClick={() => setActiveTab('controls')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'controls' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Global Controls</button>
        <button onClick={() => setActiveTab('appearance')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'appearance' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Theme</button>
        <button onClick={() => setActiveTab('language')} className={`px-6 py-3 text-sm font-bold border-b-2 ${activeTab === 'language' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>Language</button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* NEW: LOGIC & FLOW EDITOR */}
        {activeTab === 'flow' && (
            <div className="space-y-8">
                
                {/* 1. SYNC FLOW VISUALIZER */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm relative overflow-hidden">
                    <h3 className="font-bold mb-6 flex items-center gap-2"><Workflow size={18} className="text-blue-600"/> Data Synchronization Flow</h3>
                    
                    <div className="flex flex-col md:flex-row items-center gap-4 relative z-10">
                        {/* Step 1 */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 w-full md:w-48 text-center relative group">
                            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-slate-200 text-[10px] font-bold px-2 py-0.5 rounded text-slate-600">TRIGGER</div>
                            <Save className="mx-auto text-slate-400 mb-2" size={20}/>
                            <p className="text-xs font-bold text-slate-700">User Saves Data</p>
                            <p className="text-[10px] text-slate-400 mt-1">To LocalStorage</p>
                        </div>

                        <ArrowRight className="text-slate-300 hidden md:block" />
                        <div className="md:hidden text-slate-300">↓</div>

                        {/* Step 2 (Editable) */}
                        <div className="bg-brand-50 p-4 rounded-xl border-2 border-brand-200 w-full md:w-64 text-center relative">
                            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-100 text-[10px] font-bold px-2 py-0.5 rounded text-brand-700">DELAY LOGIC</div>
                            <Clock className="mx-auto text-brand-500 mb-2" size={20}/>
                            <div className="flex items-center justify-center gap-2">
                                <label className="text-xs font-bold text-brand-800">Wait:</label>
                                <input 
                                    type="number" 
                                    className="w-16 text-center border-b-2 border-brand-300 bg-transparent font-mono font-bold text-brand-900 focus:outline-none focus:border-brand-600"
                                    value={advConfig.syncDebounceMs}
                                    onChange={e => setAdvConfig({...advConfig, syncDebounceMs: Number(e.target.value)})}
                                />
                                <span className="text-xs font-bold text-brand-800">ms</span>
                            </div>
                            <p className="text-[10px] text-brand-400 mt-1">Debounce Strategy</p>
                        </div>

                        <ArrowRight className="text-slate-300 hidden md:block" />
                        <div className="md:hidden text-slate-300">↓</div>

                        {/* Step 3 (Editable) */}
                        <div className={`p-4 rounded-xl border-2 w-full md:w-64 text-center relative ${advConfig.syncStrategy === 'background' ? 'bg-green-50 border-green-200' : 'bg-slate-50 border-slate-200'}`}>
                            <div className={`absolute -top-3 left-1/2 -translate-x-1/2 text-[10px] font-bold px-2 py-0.5 rounded ${advConfig.syncStrategy === 'background' ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'}`}>EXECUTION</div>
                            {advConfig.syncStrategy === 'background' ? <Cloud className="mx-auto text-green-500 mb-2" size={20}/> : <ToggleLeft className="mx-auto text-slate-400 mb-2" size={20}/>}
                            
                            <select 
                                className="bg-transparent text-xs font-bold text-center w-full focus:outline-none cursor-pointer"
                                value={advConfig.syncStrategy}
                                onChange={e => setAdvConfig({...advConfig, syncStrategy: e.target.value as any})}
                            >
                                <option value="background">Auto Push (Background)</option>
                                <option value="manual_only">Manual Button Only</option>
                            </select>
                            
                            <p className="text-[10px] text-slate-400 mt-1">To Cloud SQL</p>
                        </div>
                    </div>
                </div>

                {/* 2. FORMULA BUILDER */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Allocation Formula */}
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                        <h3 className="font-bold mb-4 flex items-center gap-2 text-sm uppercase tracking-wider text-slate-500"><Calculator size={16}/> Smart Allocation Formula</h3>
                        <div className="space-y-4">
                            <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg">
                                <span className="text-sm font-medium text-slate-700">Needs (Pokok)</span>
                                <div className="flex items-center gap-1"><input type="number" className="w-12 text-right bg-white border rounded px-1 text-sm" value={advConfig.smartSplitNeeds} onChange={e=>setAdvConfig({...advConfig, smartSplitNeeds: Number(e.target.value)})}/> %</div>
                            </div>
                            <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg">
                                <span className="text-sm font-medium text-slate-700">Wants (Keinginan)</span>
                                <div className="flex items-center gap-1"><input type="number" className="w-12 text-right bg-white border rounded px-1 text-sm" value={advConfig.smartSplitWants} onChange={e=>setAdvConfig({...advConfig, smartSplitWants: Number(e.target.value)})}/> %</div>
                            </div>
                            <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg">
                                <span className="text-sm font-medium text-slate-700">Savings/Debt</span>
                                <div className="flex items-center gap-1"><input type="number" className="w-12 text-right bg-white border rounded px-1 text-sm" value={advConfig.smartSplitDebt} onChange={e=>setAdvConfig({...advConfig, smartSplitDebt: Number(e.target.value)})}/> %</div>
                            </div>
                            <div className="text-xs text-center text-slate-400 border-t pt-2 mt-2">Default Recurring Horizon: <input type="number" className="w-10 border rounded text-center mx-1" value={advConfig.defaultRecurringMonths} onChange={e=>setAdvConfig({...advConfig, defaultRecurringMonths: Number(e.target.value)})}/> Months</div>
                        </div>
                    </div>

                    {/* Health Score Weights */}
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                        <h3 className="font-bold mb-4 flex items-center gap-2 text-sm uppercase tracking-wider text-slate-500"><Scale size={16}/> Health Score Weights</h3>
                        <div className="space-y-4">
                            <div className="bg-slate-50 p-4 rounded-lg">
                                <div className="flex justify-between text-xs font-bold mb-2">
                                    <span>DSR (Hutang) Impact</span>
                                    <span>{advConfig.healthScoreWeightDSR}%</span>
                                </div>
                                <input type="range" min="0" max="100" className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-red-500" value={advConfig.healthScoreWeightDSR} onChange={e => setAdvConfig({...advConfig, healthScoreWeightDSR: Number(e.target.value)})} />
                            </div>
                            <div className="bg-slate-50 p-4 rounded-lg">
                                <div className="flex justify-between text-xs font-bold mb-2">
                                    <span>Savings (Liquid) Impact</span>
                                    <span>{advConfig.healthScoreWeightSavings}%</span>
                                </div>
                                <input type="range" min="0" max="100" className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-green-500" value={advConfig.healthScoreWeightSavings} onChange={e => setAdvConfig({...advConfig, healthScoreWeightSavings: Number(e.target.value)})} />
                            </div>
                            
                            <div className="flex items-center justify-between pt-2 border-t text-xs">
                                <span className="font-medium text-slate-600">Runway Assumption (If Empty):</span>
                                <div className="flex items-center gap-1">
                                    Rp <input type="number" className="w-24 border rounded p-1 text-right" value={advConfig.runwayAssumption} onChange={e => setAdvConfig({...advConfig, runwayAssumption: Number(e.target.value)})} />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 3. AI BEHAVIOR */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold mb-4 flex items-center gap-2"><BrainCircuit size={18} className="text-purple-600"/> AI System Instruction</h3>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center gap-2"><Cpu size={14}/> AI Model Version</label>
                            <select 
                                className="w-full border p-2 rounded-lg text-sm bg-slate-50"
                                value={config.aiModel || 'gemini-2.0-flash'}
                                onChange={e => setConfig({...config, aiModel: e.target.value})}
                            >
                                <optgroup label="Latest (2025)">
                                    <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                                    <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
                                    <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                                    <option value="gemini-2.0-flash-thinking-exp">Gemini 2.0 Flash Thinking</option>
                                </optgroup>
                                <optgroup label="Stable (Legacy)">
                                    <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
                                    <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
                                </optgroup>
                            </select>
                            <p className="text-[10px] text-slate-400 mt-1">Select the model compatible with your API Key quota.</p>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Persona Prompt</label>
                            <textarea 
                                className="w-full border p-3 rounded-lg text-sm h-32 font-mono"
                                placeholder="You are a strict financial advisor..."
                                value={config.aiSystemInstruction || ''}
                                onChange={e => setConfig({...config, aiSystemInstruction: e.target.value})}
                            />
                        </div>
                    </div>
                </div>
            </div>
        )}

        {/* LOGIC & RULES EDITOR */}
        {activeTab === 'rules' && (
            <div className="space-y-6">
                {/* 1. SIMULATION COSTS */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold mb-4 flex items-center gap-2"><Calculator size={18} className="text-brand-600"/> Biaya Simulasi (Defaults)</h3>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Provisi (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.provisionRate} onChange={e => setRules({...rules, provisionRate: Number(e.target.value)})} />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Admin KPR (Rp)</label>
                                <input type="number" className="w-full border p-2 rounded-lg" value={rules.adminFeeKPR} onChange={e => setRules({...rules, adminFeeKPR: Number(e.target.value)})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Admin Lain (Rp)</label>
                                <input type="number" className="w-full border p-2 rounded-lg" value={rules.adminFeeNonKPR} onChange={e => setRules({...rules, adminFeeNonKPR: Number(e.target.value)})} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Asuransi KPR (%)</label>
                                <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.insuranceRateKPR} onChange={e => setRules({...rules, insuranceRateKPR: Number(e.target.value)})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Asuransi Lain (%)</label>
                                <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.insuranceRateNonKPR} onChange={e => setRules({...rules, insuranceRateNonKPR: Number(e.target.value)})} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Notaris KPR (%)</label>
                                <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.notaryFeeKPR} onChange={e => setRules({...rules, notaryFeeKPR: Number(e.target.value)})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Notaris Lain (%)</label>
                                <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.notaryFeeNonKPR} onChange={e => setRules({...rules, notaryFeeNonKPR: Number(e.target.value)})} />
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. HEALTH & ANOMALY LOGIC */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold mb-4 flex items-center gap-2"><ShieldAlert size={18} className="text-red-600"/> Health & Anomaly Logic</h3>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Batas DSR Aman (%)</label>
                            <input type="number" className="w-full border p-2 rounded-lg" value={rules.dsrSafeLimit} onChange={e => setRules({...rules, dsrSafeLimit: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Batas DSR Waspada (%)</label>
                            <input type="number" className="w-full border p-2 rounded-lg" value={rules.dsrWarningLimit} onChange={e => setRules({...rules, dsrWarningLimit: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Threshold Anomali (%)</label>
                            <input type="number" className="w-full border p-2 rounded-lg" value={rules.anomalyPercentThreshold} onChange={e => setRules({...rules, anomalyPercentThreshold: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Min. Amount Anomali</label>
                            <input type="number" className="w-full border p-2 rounded-lg" value={rules.anomalyMinAmount} onChange={e => setRules({...rules, anomalyMinAmount: Number(e.target.value)})} />
                        </div>
                    </div>
                </div>

                {/* 3. MARKET BENCHMARKS */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold mb-4 flex items-center gap-2"><Activity size={18} className="text-green-600"/> Bunga Pasar (Benchmarks)</h3>
                    <div className="grid grid-cols-4 gap-2">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">KPR (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.benchmarkRateKPR} onChange={e => setRules({...rules, benchmarkRateKPR: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">KKB (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.benchmarkRateKKB} onChange={e => setRules({...rules, benchmarkRateKKB: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">KTA (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.benchmarkRateKTA} onChange={e => setRules({...rules, benchmarkRateKTA: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">CC (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.benchmarkRateCC} onChange={e => setRules({...rules, benchmarkRateCC: Number(e.target.value)})} />
                        </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Min. Selisih Refinance (%)</label>
                            <input type="number" step="0.1" className="w-full border p-2 rounded-lg" value={rules.refinanceGapThreshold} onChange={e => setRules({...rules, refinanceGapThreshold: Number(e.target.value)})} />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Min. Pokok Refinance</label>
                            <input type="number" className="w-full border p-2 rounded-lg" value={rules.minPrincipalForRefinance} onChange={e => setRules({...rules, minPrincipalForRefinance: Number(e.target.value)})} />
                        </div>
                    </div>
                </div>
            </div>
        )}

        {/* THEME PRESETS */}
        {activeTab === 'appearance' && (
          <div className="space-y-6">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {themePresets.map((theme: ThemeConfig) => (
                   <div 
                     key={theme.id}
                     onClick={() => setConfig({...config, currentThemePreset: theme.id})}
                     className={`cursor-pointer rounded-xl border-2 p-4 transition-all ${config.currentThemePreset === theme.id ? 'border-brand-600 bg-brand-50 shadow-md ring-2 ring-brand-200' : 'border-slate-200 hover:border-slate-300'}`}
                   >
                      <div className="flex items-center gap-3 mb-2">
                         <div className="w-8 h-8 rounded-full shadow-sm" style={{ backgroundColor: theme.primaryColor }}></div>
                         <div className="w-8 h-8 rounded-full shadow-sm" style={{ backgroundColor: theme.secondaryColor }}></div>
                         <h4 className="font-bold text-slate-900">{theme.name}</h4>
                      </div>
                      <p className="text-xs text-slate-500 mb-2">{theme.description}</p>
                      <div className="text-xs font-mono bg-white p-2 rounded border border-slate-100 text-slate-500">
                         Font: {theme.fontFamily} <br/>
                         Radius: {theme.borderRadius}
                      </div>
                   </div>
                ))}
             </div>
          </div>
        )}

        {/* GLOBAL CONTROLS */}
        {activeTab === 'controls' && (
            <div className="space-y-6">
                {/* Announcement */}
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold mb-4 flex items-center gap-2"><Megaphone size={18} className="text-brand-600"/> Global Announcement</h3>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Message Banner (User Dashboard)</label>
                            <input 
                                type="text" 
                                className="w-full border p-2 rounded-lg text-sm" 
                                placeholder="Example: System maintenance at 22:00 tonight."
                                value={config.globalAnnouncement || ''} 
                                onChange={e => setConfig({...config, globalAnnouncement: e.target.value})} 
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Type</label>
                            <select 
                                className="w-full border p-2 rounded-lg text-sm"
                                value={config.globalAnnouncementType || 'info'}
                                onChange={e => setConfig({...config, globalAnnouncementType: e.target.value})}
                            >
                                <option value="info">Info (Blue)</option>
                                <option value="warning">Warning (Yellow)</option>
                                <option value="alert">Alert (Red)</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>
        )}

        {/* LANGUAGE EDITOR */}
        {activeTab === 'language' && (
           <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex justify-between items-center mb-4">
                 <h3 className="font-bold text-slate-900 flex items-center gap-2"><Globe size={18}/> Language Manager</h3>
                 <select value={editLang} onChange={(e) => setEditLang(e.target.value as any)} className="border p-2 rounded-lg text-sm bg-slate-50">
                    <option value="id">Indonesia 🇮🇩</option>
                    <option value="en">English 🇺🇸</option>
                    <option value="es">Spanish 🇪🇸</option>
                    <option value="cn">Chinese 🇨🇳</option>
                 </select>
              </div>
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                 {Object.keys(editDict).map((key) => (
                    <div key={key} className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center text-sm">
                       <span className="font-mono text-slate-500 truncate text-xs bg-slate-50 p-2 rounded border border-slate-100" title={key}>{key}</span>
                       <input 
                         type="text" 
                         className="col-span-2 border rounded-lg px-3 py-2 w-full focus:ring-2 focus:ring-brand-500 outline-none"
                         value={editDict[key]}
                         onChange={(e) => setEditDict({...editDict, [key]: e.target.value})}
                       />
                    </div>
                 ))}
              </div>
              <div className="mt-4 pt-4 border-t flex justify-end">
                 <button type="button" onClick={handleSaveDictionary} className="px-6 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800 transition">Update Dictionary</button>
              </div>
           </div>
        )}

        {/* SYSTEM CONFIG */}
        {activeTab === 'system' && (
           <div className="bg-white p-6 rounded-xl border border-slate-200">
              <h3 className="font-bold mb-4">Core Settings</h3>
              <div className="grid md:grid-cols-2 gap-4">
                 <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">App Name</label>
                    <input type="text" className="w-full border p-2 rounded-lg" value={config.appName || ''} onChange={e => setConfig({...config, appName: e.target.value})} />
                 </div>
                 <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Backend URL</label>
                    <input type="text" className="w-full border p-2 rounded-lg" value={config.backendUrl || ''} onChange={e => setConfig({...config, backendUrl: e.target.value})} />
                 </div>
                 <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-500 mb-1">Google Client ID (OAuth)</label>
                    <input type="text" className="w-full border p-2 rounded-lg font-mono text-xs" value={config.googleClientId || ''} onChange={e => setConfig({...config, googleClientId: e.target.value})} />
                 </div>
              </div>
           </div>
        )}

        {activeTab !== 'language' && (
            <div className="flex justify-end pt-4">
            <button type="submit" className="px-6 py-3 bg-brand-600 text-white font-bold rounded-lg shadow-lg hover:bg-brand-700 transition flex items-center gap-2">
                <Save size={18} />
                {t("btn.save")}
            </button>
            </div>
        )}
      </form>
    </div>
  );
}
