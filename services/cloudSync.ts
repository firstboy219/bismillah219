
import { getConfig, getDB, saveDB, getUserData, purgeSoftDeletedData, saveConfig } from './mockDb';
import { DebtItem, TaskItem, IncomeItem, DailyExpense, PaymentRecord, SinkingFund, User, ExpenseItem, DebtInstallment, QAScenario, QARunHistory, AIAgent, AppConfig } from '../types';
import { addLogEntry } from './activityLogger';

interface SyncPayload {
    meta?: { timestamp: string };
    userId: string; 
    users?: User[];
    debts?: DebtItem[];
    debtInstallments?: DebtInstallment[]; 
    incomes?: IncomeItem[];
    allocations?: Record<string, ExpenseItem[]>;
    tasks?: TaskItem[];
    dailyExpenses?: DailyExpense[];
    paymentRecords?: PaymentRecord[];
    sinkingFunds?: SinkingFund[];
    qaScenarios?: QAScenario[];
    qaHistory?: QARunHistory[];
    baConfigurations?: any[]; 
    aiAgents?: AIAgent[];
    config?: AppConfig; 
}

const getBackend = () => {
    const config = getConfig();
    let url = config.backendUrl || 'http://localhost:8080';
    return url.replace(/\/$/, '');
};

const SYNC_TIMESTAMP_KEY = 'paydone_last_push_time';

const forceLogout = () => {
    console.warn("Session Expired or Invalid. Forcing Logout...");
    localStorage.removeItem('paydone_session_token');
    localStorage.removeItem('paydone_active_user');
    localStorage.removeItem('paydone_last_sync_time');
    localStorage.removeItem('paydone_last_pull_time');
    if (window.location.hash !== '#/login') {
        window.location.href = '#/login';
        window.location.reload();
    }
};

export const getHeaders = (userId: string) => {
    const token = localStorage.getItem('paydone_session_token') || '';
    return {
        'Content-Type': 'application/json',
        'x-user-id': userId,
        'x-session-token': token
    };
};

const fmtDate = (val: any): string | null => {
    if (!val) return null;
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return null;
        return d.toISOString().split('T')[0];
    } catch (e) {
        return null;
    }
};

const mergeCollection = <T extends { id: string }>(localList: T[], remoteList?: T[]): T[] => {
    if (!remoteList || remoteList.length === 0) return localList;
    const map = new Map(localList.map(item => [item.id, item]));
    remoteList.forEach(item => {
        map.set(item.id, item);
    });
    return Array.from(map.values());
};

const pruneCollection = <T extends { id: string }>(list: T[], deletedIds?: string[]): T[] => {
    if (!deletedIds || deletedIds.length === 0) return list;
    const deleteSet = new Set(deletedIds);
    return list.filter(item => !deleteSet.has(item.id));
};

const runSmartSchemaAdaptation = (serverData: any) => {
    console.log("[AI Adapter] Performing strict Schema Translation (Snake -> Camel)...");
    
    if (serverData.debts && Array.isArray(serverData.debts)) {
        serverData.debts = serverData.debts.map((d: any) => ({
            ...d,
            id: d.id,
            userId: d.user_id || d.userId,
            name: d.name,
            type: d.type,
            bankName: d.bank_name || d.bankName || '',
            interestStrategy: d.interest_strategy || d.interestStrategy || 'FIXED',
            originalPrincipal: Number(d.original_principal || d.originalPrincipal || 0),
            totalLiability: Number(d.total_liability || d.totalLiability || 0),
            monthlyPayment: Number(d.monthly_payment || d.monthlyPayment || 0),
            remainingPrincipal: Number(d.remaining_principal || d.remainingPrincipal || 0),
            interestRate: Number(d.interest_rate || d.interestRate || 0),
            dueDate: Number(d.due_date || d.dueDate || 1),
            startDate: d.start_date || d.startDate || new Date().toISOString(),
            endDate: d.end_date || d.endDate || new Date().toISOString(),
            stepUpSchedule: typeof (d.step_up_schedule || d.stepUpSchedule) === 'string'
                ? JSON.parse(d.step_up_schedule || d.stepUpSchedule)
                : (d.step_up_schedule || d.stepUpSchedule || []),
            updatedAt: d.updated_at || d.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.incomes && Array.isArray(serverData.incomes)) {
        serverData.incomes = serverData.incomes.map((i: any) => ({
            ...i,
            userId: i.user_id || i.userId,
            amount: Number(i.amount || 0), 
            dateReceived: i.date_received || i.dateReceived || null,
            updatedAt: i.updated_at || i.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.debtInstallments && Array.isArray(serverData.debtInstallments)) {
        serverData.debtInstallments = serverData.debtInstallments.map((i: any) => ({
            ...i,
            userId: i.user_id || i.userId,
            debtId: i.debt_id || i.debtId,
            dueDate: i.due_date || i.dueDate,
            amount: Number(i.amount || 0),
            principalPart: Number(i.principal_part || i.principalPart || 0),
            interestPart: Number(i.interest_part || i.interestPart || 0),
            remainingBalance: Number(i.remaining_balance || i.remainingBalance || 0),
            status: (i.status || 'pending').toLowerCase(),
            updatedAt: i.updated_at || i.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.dailyExpenses && Array.isArray(serverData.dailyExpenses)) {
        serverData.dailyExpenses = serverData.dailyExpenses.map((e: any) => ({
            ...e,
            userId: e.user_id || e.userId,
            allocationId: e.allocation_id || e.allocationId || null,
            amount: Number(e.amount || 0),
            receiptImage: e.receipt_image || e.receiptImage || null,
            updatedAt: e.updated_at || e.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.paymentRecords && Array.isArray(serverData.paymentRecords)) {
        serverData.paymentRecords = serverData.paymentRecords.map((p: any) => ({
            ...p,
            userId: p.user_id || p.userId,
            debtId: p.debt_id || p.debtId,
            paidDate: p.paid_date || p.paidDate,
            sourceBank: p.source_bank || p.sourceBank || '',
            amount: Number(p.amount || 0),
            updatedAt: p.updated_at || p.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.sinkingFunds && Array.isArray(serverData.sinkingFunds)) {
        serverData.sinkingFunds = serverData.sinkingFunds.map((s: any) => ({
            ...s,
            userId: s.user_id || s.userId,
            targetAmount: Number(s.target_amount || s.targetAmount || 0),
            currentAmount: Number(s.current_amount || s.currentAmount || 0),
            updatedAt: s.updated_at || s.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.tasks && Array.isArray(serverData.tasks)) {
        serverData.tasks = serverData.tasks.map((t: any) => ({
            ...t,
            userId: t.user_id || t.userId,
            dueDate: t.due_date || t.dueDate,
            updatedAt: t.updated_at || t.updatedAt || new Date().toISOString(),
        }));
    }
    
    if (serverData.users && Array.isArray(serverData.users)) {
        serverData.users = serverData.users.map((u: any) => ({
            ...u,
            lastLogin: u.last_login || u.lastLogin,
            photoUrl: u.photo_url || u.photoUrl,
            parentUserId: u.parent_user_id || u.parentUserId,
            sessionToken: u.session_token || u.sessionToken
        }));
    }
    
    if (serverData.qaScenarios && Array.isArray(serverData.qaScenarios)) {
        serverData.qaScenarios = serverData.qaScenarios.map((q: any) => ({
            ...q,
            expectedStatus: q.expected_status || q.expectedStatus,
            isNegativeCase: q.is_negative_case || q.isNegativeCase,
            lastRun: q.last_run || q.lastRun,
            lastStatus: q.last_status || q.lastStatus,
            createdAt: q.created_at || q.createdAt
        }));
    }
    if (serverData.qaHistory && Array.isArray(serverData.qaHistory)) {
        serverData.qaHistory = serverData.qaHistory.map((h: any) => ({
            ...h,
            scenarioId: h.scenario_id || h.scenarioId,
            resultMessage: h.result_message || h.resultMessage,
            durationMs: h.duration_ms || h.durationMs
        }));
    }
    if (serverData.baConfigurations && Array.isArray(serverData.baConfigurations)) {
        serverData.baConfigurations = serverData.baConfigurations.map((b: any) => ({
            ...b,
            updatedAt: b.updated_at || b.updatedAt
        }));
    }
    
    if (serverData.aiAgents && Array.isArray(serverData.aiAgents)) {
        serverData.aiAgents = serverData.aiAgents.map((a: any) => ({
            id: a.id,
            name: a.name,
            description: a.description,
            model: a.model,
            systemInstruction: a.systemInstruction || a.system_instruction, 
            temperature: Number(a.temperature),
            updatedAt: a.updatedAt || a.updated_at
        }));
    }

    return serverData;
};

const prepareOutgoingPayload = (payload: any): any => {
    return payload;
};

export const pullUserDataFromCloud = async (userId: string, forceFullSync: boolean = false, onProgress?: (msg: string) => void): Promise<any> => {
    if (!userId) throw new Error("UNAUTHORIZED: Missing User ID");

    try {
        const baseUrl = getBackend();
        const lastSync = forceFullSync ? '1970-01-01T00:00:00.000Z' : (localStorage.getItem('paydone_last_pull_time') || ''); 
        
        if (onProgress) onProgress(forceFullSync ? "Initiating Full Sync..." : "Checking for updates...");
        
        console.log(`[Sync] Pulling data for ${userId}. Full Sync: ${forceFullSync}, Last Sync: ${lastSync}`);

        const response = await fetch(`${baseUrl}/api/sync?userId=${userId}&lastSync=${lastSync}`, {
            method: 'GET',
            headers: getHeaders(userId),
        });

        if (response.status === 401) {
            forceLogout();
            throw new Error("SESSION_EXPIRED");
        }
        
        if (response.status === 403) {
            console.error("Sync Forbidden (403)");
            throw new Error("ACCESS_DENIED_403");
        }

        if (!response.ok) throw new Error(`HTTP Error ${response.status}: Server Unreachable`);

        const rawText = await response.text();
        let serverData: any;

        if (onProgress) onProgress("Verifying Integrity...");
        if (forceFullSync && onProgress) await new Promise(r => setTimeout(r, 300)); 

        try {
            serverData = JSON.parse(rawText);
        } catch (parseError) {
            console.error("[Sync Fatal] Response is not valid JSON:", rawText.substring(0, 100));
            throw new Error("MALFORMED_JSON_RESPONSE");
        }
        
        try {
            serverData = runSmartSchemaAdaptation(serverData);
        } catch (adapterError) {
            console.error("AI Adapter failed:", adapterError);
        }

        const db = getDB();

        if (onProgress) onProgress("Merging: Users & Profiles...");
        db.users = mergeCollection(db.users, serverData.users);
        
        if (onProgress) onProgress("Merging: Debts & Liabilities...");
        db.debts = mergeCollection(db.debts, serverData.debts);
        db.debtInstallments = mergeCollection(db.debtInstallments || [], serverData.debtInstallments);
        
        if (onProgress) onProgress("Merging: Income Streams...");
        db.incomes = mergeCollection(db.incomes, serverData.incomes);
        
        if (onProgress) onProgress("Merging: Expenses & Logs...");
        db.dailyExpenses = mergeCollection(db.dailyExpenses, serverData.dailyExpenses);
        db.paymentRecords = mergeCollection(db.paymentRecords, serverData.paymentRecords);
        
        if (onProgress) onProgress("Merging: Plans & Allocations...");
        db.tasks = mergeCollection(db.tasks, serverData.tasks);
        db.sinkingFunds = mergeCollection(db.sinkingFunds || [], serverData.sinkingFunds);
        db.qaScenarios = mergeCollection(db.qaScenarios || [], serverData.qaScenarios);
        db.qaHistory = mergeCollection(db.qaHistory || [], serverData.qaHistory);
        db.baConfigurations = mergeCollection(db.baConfigurations || [], serverData.baConfigurations);
        
        db.aiAgents = mergeCollection(db.aiAgents || [], serverData.aiAgents);

        if (serverData.config) {
            if (onProgress) onProgress("Syncing System Configuration...");
            saveConfig(serverData.config); 
        } else if (serverData.appSettings) {
            const remoteConfig = serverData.appSettings;
            saveConfig({
                geminiApiKey: remoteConfig.gemini_api_key,
                backendUrl: remoteConfig.backend_url,
                sourceCodeUrl: remoteConfig.source_code_url
            });
        }

        if (serverData.baConfigurations?.length) {
             const savedAllocations = serverData.baConfigurations.find((c: any) => c.type === 'user_allocations' && (c.data?.userId === userId || c.id.includes(userId)));
             if (savedAllocations && savedAllocations.data?.allocations) {
                db.allocations = savedAllocations.data.allocations;
             }
        }

        if (serverData.deletedRecords) {
            if (onProgress) onProgress("Cleaning up stale data...");
            const tombstones = serverData.deletedRecords;
            db.debts = pruneCollection(db.debts, tombstones.debts);
            db.debtInstallments = pruneCollection(db.debtInstallments, tombstones.debtInstallments);
            db.incomes = pruneCollection(db.incomes, tombstones.incomes);
            db.tasks = pruneCollection(db.tasks, tombstones.tasks);
            db.dailyExpenses = pruneCollection(db.dailyExpenses, tombstones.dailyExpenses);
            db.paymentRecords = pruneCollection(db.paymentRecords, tombstones.paymentRecords);
            db.sinkingFunds = pruneCollection(db.sinkingFunds, tombstones.sinkingFunds);
        }

        if (onProgress) onProgress("Finalizing Local Database...");
        saveDB(db);
        if (serverData.meta?.timestamp) {
            localStorage.setItem('paydone_last_pull_time', serverData.meta.timestamp);
        }
        
        if (onProgress) onProgress("Sync Complete!");
        if (forceFullSync && onProgress) await new Promise(r => setTimeout(r, 500));

        return getUserData(userId);

    } catch (error: any) {
        if (error.message === 'SESSION_EXPIRED') throw error;
        if (error.message === 'ACCESS_DENIED_403') {
            throw new Error("Access Denied (403): Verify user ID and permissions.");
        }
        if (!error.message.includes('404')) {
            alert(`🛑 GAGAL MENARIK DATA DARI CLOUD\n\nPesan Error: ${error.message}\n\nSistem beralih ke mode Offline.`);
        }
        if (error.message.includes('404')) return null;
        throw error;
    }
};

export const pushPartialUpdate = async (userId: string, payload: Partial<SyncPayload>): Promise<boolean> => {
    if (!userId) return false;
    const baseUrl = getBackend();
    const finalPayload = { ...payload, userId };
    const cleanPayload = prepareOutgoingPayload(finalPayload);

    try {
        console.log(`[Sync] Pushing partial update (${Object.keys(payload).join(', ')})`);
        const response = await fetch(`${baseUrl}/api/sync`, {
            method: 'POST',
            headers: getHeaders(userId),
            body: JSON.stringify(cleanPayload)
        });

        if (response.status === 401) {
            forceLogout();
            throw new Error("SESSION_EXPIRED");
        }
        
        if (response.status === 403) {
            console.error("Push Forbidden (403)");
            return false;
        }

        if (!response.ok) throw new Error(await response.text());
        return true;
    } catch (e: any) {
        if (e.message === 'SESSION_EXPIRED') return false;
        console.error("Partial Sync Failed", e);
        return false;
    }
};

const executeSmartPush = async (userId: string, fullPayload: SyncPayload) => {
    const baseUrl = getBackend();
    const cleanPayload = prepareOutgoingPayload(fullPayload);

    try {
        console.log("[SmartSync] Attempt 1: Full Payload Push");
        const res = await fetch(`${baseUrl}/api/sync`, {
            method: 'POST',
            headers: getHeaders(userId),
            body: JSON.stringify(cleanPayload)
        });
        
        if (res.status === 401) {
            forceLogout();
            throw new Error("SESSION_EXPIRED");
        }
        
        if (res.status === 403) {
            throw new Error("ACCESS_DENIED_403");
        }
        
        if (res.ok) return true;
        
        if (res.status !== 413 && res.status !== 504 && res.status !== 500) {
             throw new Error(`Server Error ${res.status}`);
        }
        console.warn(`[SmartSync] Attempt 1 Failed (${res.status}). Switching to Modular Strategy.`);
    } catch (e: any) {
        if (e.message === 'SESSION_EXPIRED') throw e;
        if (e.message === 'ACCESS_DENIED_403') throw e;
        console.warn("[SmartSync] Network/Size Issue. Switching strategies.", e);
    }

    const collections = [
        { key: 'debts', data: fullPayload.debts },
        { key: 'debtInstallments', data: fullPayload.debtInstallments },
        { key: 'incomes', data: fullPayload.incomes },
        { key: 'dailyExpenses', data: fullPayload.dailyExpenses }, 
        { key: 'tasks', data: fullPayload.tasks },
        { key: 'paymentRecords', data: fullPayload.paymentRecords },
        { key: 'sinkingFunds', data: fullPayload.sinkingFunds },
        { key: 'baConfigurations', data: fullPayload.baConfigurations },
        { key: 'aiAgents', data: fullPayload.aiAgents },
        { key: 'config', data: fullPayload.config ? [fullPayload.config] : [] }
    ];

    for (const col of collections) {
        if (!col.data || col.data.length === 0) continue;
        const BATCH_SIZE = 50;
        
        if (col.key !== 'config' && col.data.length > BATCH_SIZE) {
            console.log(`[SmartSync] Micro-batching ${col.key} (${col.data.length} items)...`);
            for (let i = 0; i < col.data.length; i += BATCH_SIZE) {
                const chunk = col.data.slice(i, i + BATCH_SIZE);
                try {
                    await pushPartialUpdate(userId, { userId, [col.key]: chunk });
                } catch (err) {
                    console.error(`[SmartSync] Failed to push chunk ${i} of ${col.key}`, err);
                }
            }
        } else {
            console.log(`[SmartSync] Sending collection ${col.key}...`);
            const payloadData = col.key === 'config' ? col.data[0] : col.data;
            await pushPartialUpdate(userId, { userId, [col.key]: payloadData });
        }
    }
    return true; 
};

export const pushUserDataToCloud = async (userId: string, data: any): Promise<boolean> => {
    if (!userId) return false;

    const pushStartTime = new Date().toISOString();
    const lastPushTime = localStorage.getItem(SYNC_TIMESTAMP_KEY) || '1970-01-01T00:00:00.000Z';
    const baseUrl = getBackend();

    const splitData = (items: any[]) => {
        const toDelete: any[] = [];
        const toSync: any[] = [];
        if (!items) return { toDelete, toSync };
        items.forEach(item => {
            if (item._deleted) {
                toDelete.push(item);
            } else {
                if (!item.updatedAt || item.updatedAt > lastPushTime) {
                    toSync.push(item);
                }
            }
        });
        return { toDelete, toSync };
    };

    const debtSplit = splitData(data.debts);
    const incomeSplit = splitData(data.incomes);
    const expenseSplit = splitData(data.dailyExpenses);
    const installSplit = splitData(data.debtInstallments);
    const taskSplit = splitData(data.tasks);
    const fundSplit = splitData(data.sinkingFunds);
    const recordSplit = splitData(data.paymentRecords);
    const agentSplit = splitData(data.aiAgents);
    
    let configToSync: AppConfig | undefined;
    if (data.config && (!data.config.updatedAt || data.config.updatedAt > lastPushTime)) {
        configToSync = data.config;
    }

    const allocationBlob = {
        id: `alloc-store-${userId}`,
        type: 'user_allocations',
        data: { userId, allocations: data.allocations },
        updatedAt: pushStartTime 
    };

    let allocationHasUpdates = false;
    if (data.allocations) {
        for (const key in data.allocations) {
            const list = data.allocations[key];
            if (list.some((i: any) => !i.updatedAt || i.updatedAt > lastPushTime)) {
                allocationHasUpdates = true;
                break;
            }
        }
    }

    const hasUpdates = [
        debtSplit.toSync, incomeSplit.toSync, expenseSplit.toSync, installSplit.toSync, 
        taskSplit.toSync, fundSplit.toSync, recordSplit.toSync, agentSplit.toSync
    ].some(arr => arr.length > 0) || allocationHasUpdates || !!configToSync;

    const hasDeletes = [
        debtSplit.toDelete, incomeSplit.toDelete, expenseSplit.toDelete, installSplit.toDelete,
        taskSplit.toDelete, fundSplit.toDelete, recordSplit.toDelete
    ].some(arr => arr.length > 0);

    if (!hasUpdates && !hasDeletes) {
        console.log("[Sync] No changes detected. Skipping push.");
        localStorage.setItem(SYNC_TIMESTAMP_KEY, pushStartTime);
        return true;
    }

    try {
        const promises: Promise<any>[] = [];

        if (hasUpdates) {
            const payload: SyncPayload = {
                userId: userId,
                users: data.users.filter((u: any) => u.id === userId),
                debts: debtSplit.toSync.map((d: any) => ({ ...d, startDate: fmtDate(d.startDate), endDate: fmtDate(d.endDate) })),
                debtInstallments: installSplit.toSync.map((i: any) => ({ ...i, dueDate: fmtDate(i.dueDate) })), 
                incomes: incomeSplit.toSync.map((i: any) => ({ ...i, dateReceived: fmtDate(i.dateReceived) })), 
                allocations: data.allocations, 
                tasks: taskSplit.toSync.map((t: any) => ({ ...t, dueDate: fmtDate(t.dueDate) })),
                dailyExpenses: expenseSplit.toSync.map((e: any) => ({ ...e, date: fmtDate(e.date) })),
                paymentRecords: recordSplit.toSync.map((p: any) => ({ ...p, paidDate: fmtDate(p.paidDate) })),
                sinkingFunds: fundSplit.toSync.map((s: any) => ({ ...s, deadline: fmtDate(s.deadline) })),
                qaScenarios: data.qaScenarios,
                qaHistory: data.qaHistory,
                baConfigurations: [...(data.baConfigurations || []), allocationBlob],
                aiAgents: agentSplit.toSync,
                config: configToSync
            };
            promises.push(executeSmartPush(userId, payload));
        }

        const deleteEndpointMap: Record<string, any[]> = {
            'debts': debtSplit.toDelete,
            'incomes': incomeSplit.toDelete,
            'daily-expenses': expenseSplit.toDelete,
        };

        Object.entries(deleteEndpointMap).forEach(([endpoint, items]) => {
            if (items.length > 0) {
                items.forEach(item => {
                    const delReq = fetch(`${baseUrl}/api/${endpoint}/${item.id}?userId=${userId}`, {
                        method: 'DELETE',
                        headers: getHeaders(userId)
                    }).then(async res => {
                        if (res.status === 401) {
                            forceLogout();
                            throw new Error("SESSION_EXPIRED");
                        }
                        if (res.status === 403) throw new Error("ACCESS_DENIED_403");
                        if (!res.ok) console.warn(`Delete failed for ${item.id}`);
                        return res;
                    });
                    promises.push(delReq);
                });
            }
        });

        await Promise.all(promises);

        localStorage.setItem(SYNC_TIMESTAMP_KEY, pushStartTime);
        purgeSoftDeletedData(userId);

        return true;

    } catch (error: any) {
        if (error.message === 'SESSION_EXPIRED') throw error;
        if (error.message === 'ACCESS_DENIED_403') {
            console.error("Push Failed: 403 Forbidden");
            return false;
        }
        console.error("Push Error:", error);
        throw error; 
    }
};
