
export const GOLDEN_SERVER_JS = `
const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const crypto = require('crypto');
const { GoogleGenerativeAI } = require('@google/genai'); 
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

const dbConfig = { 
    user: process.env.DB_USER, 
    password: process.env.DB_PASS, 
    database: process.env.DB_NAME 
};

if (process.env.INSTANCE_UNIX_SOCKET) { 
    dbConfig.host = process.env.INSTANCE_UNIX_SOCKET; 
} else { 
    dbConfig.host = '127.0.0.1'; 
}

const pool = new Pool(dbConfig);

// --- HELPER: SAFE DATE FORMATTER ---
const toISODate = (dateVal) => {
    if (!dateVal) return null;
    try {
        if (typeof dateVal === 'string') {
            if (dateVal.includes('T')) return dateVal.split('T')[0];
            if (dateVal.match(/^\\d{4}-\\d{2}-\\d{2}/)) return dateVal.substring(0, 10);
            return null;
        }
        if (dateVal instanceof Date) return dateVal.toISOString().split('T')[0];
        return null;
    } catch (e) { return null; }
};

// --- HELPER: DYNAMIC API KEY ---
const getSystemConfig = async (client) => {
    try {
        const res = await client.query("SELECT data FROM sync_data WHERE collection_name = 'app_settings' LIMIT 1");
        if (res.rows.length > 0 && res.rows[0].data?.gemini_api_key) {
            return res.rows[0].data.gemini_api_key;
        }
    } catch(e) { console.error("Config Fetch Error", e); }
    return process.env.GEMINI_API_KEY; 
};

const initDB = async () => {
  try {
    const client = await pool.connect();
    console.log("🛠️ Initializing Tables...");
    
    await client.query(\`CREATE TABLE IF NOT EXISTS users (id VARCHAR(255) PRIMARY KEY, username VARCHAR(255), email VARCHAR(255), password VARCHAR(255), role VARCHAR(50), status VARCHAR(50), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_login TIMESTAMP, photo_url TEXT, parent_user_id VARCHAR(255), session_token VARCHAR(255));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS debts (id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255), name VARCHAR(255), type VARCHAR(50), original_principal NUMERIC, total_liability NUMERIC, monthly_payment NUMERIC, remaining_principal NUMERIC, interest_rate NUMERIC, start_date DATE, end_date DATE, due_date INT, bank_name VARCHAR(100), interest_strategy VARCHAR(50), step_up_schedule JSONB);\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS debt_installments (id VARCHAR(255) PRIMARY KEY, debt_id VARCHAR(255), user_id VARCHAR(255), period INT, due_date DATE, amount NUMERIC, principal_part NUMERIC, interest_part NUMERIC, remaining_balance NUMERIC, status VARCHAR(50) DEFAULT 'pending', notes TEXT);\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS incomes (id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255), source VARCHAR(255), amount NUMERIC, type VARCHAR(50), frequency VARCHAR(50), date_received DATE, notes TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS daily_expenses (id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255), date DATE, title VARCHAR(255), amount NUMERIC, category VARCHAR(100), notes TEXT, receipt_image TEXT, allocation_id VARCHAR(255));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS payment_records (id VARCHAR(255) PRIMARY KEY, debt_id VARCHAR(255), user_id VARCHAR(255), amount NUMERIC, paid_date DATE, source_bank VARCHAR(100), status VARCHAR(50));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS sinking_funds (id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255), name VARCHAR(255), target_amount NUMERIC, current_amount NUMERIC, deadline DATE, icon VARCHAR(50), color VARCHAR(50));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS tasks (id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255), title VARCHAR(255), category VARCHAR(50), status VARCHAR(50), due_date DATE, context VARCHAR(50));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS sync_data (id SERIAL PRIMARY KEY, collection_name VARCHAR(50) UNIQUE, data JSONB, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);\`);
    
    // NEW: AI AGENTS TABLE
    await client.query(\`CREATE TABLE IF NOT EXISTS ai_agents (id VARCHAR(255) PRIMARY KEY, name VARCHAR(255), description TEXT, model VARCHAR(100), system_instruction TEXT, temperature NUMERIC, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);\`);

    await client.query(\`CREATE TABLE IF NOT EXISTS banks (id VARCHAR(255) PRIMARY KEY, name VARCHAR(255), type VARCHAR(50), promo_rate NUMERIC, fixed_year INT);\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS qa_scenarios (id VARCHAR(255) PRIMARY KEY, name VARCHAR(255), category VARCHAR(50), type VARCHAR(50), target VARCHAR(255), method VARCHAR(10), payload TEXT, description TEXT, expected_status INT, is_negative_case BOOLEAN, created_at TIMESTAMP, last_run TIMESTAMP, last_status VARCHAR(50));\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS qa_history (id VARCHAR(255) PRIMARY KEY, scenario_id VARCHAR(255), timestamp TIMESTAMP, status VARCHAR(50), result_message TEXT, duration_ms INT);\`);
    await client.query(\`CREATE TABLE IF NOT EXISTS ba_configurations (id VARCHAR(255) PRIMARY KEY, type VARCHAR(50), data JSONB, updated_at TIMESTAMP);\`);

    try {
        await client.query('ALTER TABLE debt_installments ADD COLUMN IF NOT EXISTS principal_part NUMERIC');
        await client.query('ALTER TABLE debt_installments ADD COLUMN IF NOT EXISTS interest_part NUMERIC');
        await client.query('ALTER TABLE debt_installments ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC');
        await client.query('ALTER TABLE debt_installments ADD COLUMN IF NOT EXISTS notes TEXT');
        await client.query('ALTER TABLE daily_expenses ADD COLUMN IF NOT EXISTS allocation_id VARCHAR(255)');
        await client.query('ALTER TABLE sinking_funds ADD COLUMN IF NOT EXISTS icon VARCHAR(50)');
        await client.query('ALTER TABLE sinking_funds ADD COLUMN IF NOT EXISTS color VARCHAR(50)');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS session_token VARCHAR(255)');
        await client.query('ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
    } catch (e) {
        console.warn("Migration warning:", e.message);
    }

    client.release();
    console.log("✅ All Tables Initialized");
  } catch (err) { console.error("❌ DB Init Error:", err.message); }
};

initDB();

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok', timestamp: new Date() }));

app.get('/api/admin/source-code', (req, res) => {
    fs.readFile(__filename, 'utf8', (err, data) => {
        if (err) return res.status(500).send('Error reading source');
        res.set('Content-Type', 'text/plain');
        res.send(data);
    });
});

// --- AUTH: GOOGLE EXCHANGE V44.18 ---
app.post('/api/auth/google', async (req, res) => {
    const { user } = req.body; 
    if (!user || !user.email) return res.status(400).json({error: "Invalid user payload"});
    
    const client = await pool.connect();
    try {
        const sessionToken = crypto.randomUUID();
        const check = await client.query('SELECT * FROM users WHERE email = $1', [user.email]);
        let dbUser;
        
        if (check.rows.length > 0) {
            dbUser = check.rows[0];
            await client.query('UPDATE users SET session_token = $1, last_login = NOW(), photo_url = $2 WHERE id = $3', [sessionToken, user.photoURL, dbUser.id]);
        } else {
            const newId = user.uid || \`u-g-\${Date.now()}\`;
            await client.query('INSERT INTO users (id, username, email, role, status, created_at, last_login, photo_url, session_token) VALUES ($1, $2, $3, $4, $5, NOW(), NOW(), $6, $7)', [newId, user.displayName, user.email, 'user', 'active', user.photoURL, sessionToken]);
            dbUser = { id: newId, username: user.displayName, email: user.email, role: 'user', status: 'active', photo_url: user.photoURL };
        }
        
        res.json({
            user: { id: dbUser.id, username: dbUser.username, email: dbUser.email, role: dbUser.role, status: dbUser.status, photoUrl: user.photoURL, sessionToken: sessionToken }
        });
    } catch(e) {
        res.status(500).json({error: e.message});
    } finally {
        client.release();
    }
});

// --- AUTH: LOGIN V44.15 ---
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body; 
    const client = await pool.connect();
    try {
        const result = await client.query('SELECT * FROM users WHERE (email = $1 OR username = $1) AND password = $2', [email, password]);
        if (result.rows.length > 0) {
            const user = result.rows[0];
            if (user.status === 'inactive') return res.status(403).json({ error: "Account is inactive." });
            const sessionToken = crypto.randomUUID();
            await client.query('UPDATE users SET session_token = $1, last_login = NOW() WHERE id = $2', [sessionToken, user.id]);
            res.json({ user: { id: user.id, username: user.username, email: user.email, role: user.role, status: user.status, photoUrl: user.photo_url, sessionToken: sessionToken } });
        } else {
            res.status(401).json({ error: "Invalid credentials" });
        }
    } catch (e) {
        res.status(500).json({ error: e.message });
    } finally {
        client.release();
    }
});

// --- AI ENDPOINT (ROBUST FALLBACK V45) ---
app.post('/api/ai/analyze', async (req, res) => {
    const client = await pool.connect();
    try {
        const apiKey = await getSystemConfig(client);
        if (!apiKey) return res.status(500).json({ error: "API Key Config Missing" });
        
        const genAI = new GoogleGenerativeAI(apiKey);
        
        const modelsToTry = [
            req.body.model || "gemini-3-flash-preview",
            "gemini-2.0-flash-exp",
            "gemini-1.5-flash"
        ];

        let result = null;
        let lastError = null;

        for (const modelName of modelsToTry) {
            try {
                const modelConfig = { model: modelName };
                if (req.body.systemInstruction) {
                    modelConfig.systemInstruction = req.body.systemInstruction;
                }
                const model = genAI.getGenerativeModel(modelConfig);
                result = await model.generateContent(req.body.prompt);
                
                if (result && result.response) {
                    break;
                }
            } catch (e) {
                lastError = e;
                continue;
            }
        }

        if (result) {
            res.json({ text: result.response.text() });
        } else {
            throw lastError || new Error("All AI models failed.");
        }

    } catch (e) { 
        console.error("AI Error:", e);
        res.status(500).json({ error: e.message }); 
    } finally { 
        client.release(); 
    }
});

// ... (Rest of sync endpoints) ...
app.post('/api/admin/kill-session', async (req, res) => { const { targetUserId, adminKey } = req.body; const currentProjectId = process.env.GCP_PROJECT || 'gen-lang-client-0662447520'; if (adminKey !== currentProjectId) return res.status(403).json({ error: "Invalid Admin Key" }); const client = await pool.connect(); try { await client.query('UPDATE users SET session_token = NULL WHERE id = $1', [targetUserId]); res.json({ message: "Session Killed" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.get('/api/admin/banks', async (req, res) => { const client = await pool.connect(); try { const r = await client.query('SELECT * FROM banks ORDER BY name ASC'); res.json(r.rows.map(r => ({ id: r.id, name: r.name, type: r.type, promoRate: Number(r.promo_rate), fixedYear: Number(r.fixed_year) }))); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.post('/api/admin/banks', async (req, res) => { const { id, name, type, promoRate, fixedYear } = req.body; const client = await pool.connect(); try { await client.query(\`INSERT INTO banks (id, name, type, promo_rate, fixed_year) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, type = EXCLUDED.type, promo_rate = EXCLUDED.promo_rate, fixed_year = EXCLUDED.fixed_year\`, [id, name, type, promoRate, fixedYear]); res.json({ message: "Bank Saved" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.delete('/api/admin/banks/:id', async (req, res) => { const client = await pool.connect(); try { await client.query('DELETE FROM banks WHERE id = $1', [req.params.id]); res.json({ message: "Bank Deleted" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.get('/api/admin/users', async (req, res) => { const client = await pool.connect(); try { const query = \`SELECT u.id, u.username, u.email, u.role, u.status, u.last_login, u.parent_user_id, COALESCE(SUM(d.remaining_principal), 0) as total_debt, COALESCE(SUM(d.monthly_payment), 0) as monthly_obligation, (SELECT COALESCE(SUM(amount), 0) FROM incomes WHERE user_id = u.id) as total_income FROM users u LEFT JOIN debts d ON u.id = d.user_id GROUP BY u.id\`; const r = await client.query(query); res.json(r.rows.map(r => ({ id: r.id, username: r.username, email: r.email, role: r.role, status: r.status, lastLogin: r.last_login, parentUserId: r.parent_user_id, totalDebt: Number(r.total_debt), monthlyObligation: Number(r.monthly_obligation), totalIncome: Number(r.total_income) }))); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.patch('/api/admin/users/:id/status', async (req, res) => { const client = await pool.connect(); try { await client.query('UPDATE users SET status = $1 WHERE id = $2', [req.body.status, req.params.id]); res.json({ message: "Status updated" }); } catch(e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.get('/api/admin/users/:id/financials', async (req, res) => { const client = await pool.connect(); try { const debts = await client.query('SELECT * FROM debts WHERE user_id = $1', [req.params.id]); const incomes = await client.query('SELECT * FROM incomes WHERE user_id = $1', [req.params.id]); res.json({ debts: debts.rows.map(d => ({ id: d.id, name: d.name, type: d.type, remainingPrincipal: Number(d.remaining_principal), monthlyPayment: Number(d.monthly_payment), bankName: d.bank_name })), incomes: incomes.rows.map(i => ({ amount: Number(i.amount), source: i.source })) }); } catch(e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.post('/api/admin/reset-user-data', async (req, res) => { const client = await pool.connect(); try { await client.query('BEGIN'); await client.query('DELETE FROM debts WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM debt_installments WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM incomes WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM daily_expenses WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM tasks WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM payment_records WHERE user_id = $1', [req.body.targetUserId]); await client.query('DELETE FROM sinking_funds WHERE user_id = $1', [req.body.targetUserId]); await client.query('COMMIT'); res.json({ message: "Reset success" }); } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.get('/api/diagnostics', async (req, res) => { const client = await pool.connect(); try { const result = await client.query("SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position"); const schema = {}; result.rows.forEach(row => { if (!schema[row.table_name]) schema[row.table_name] = []; schema[row.table_name].push({ name: row.column_name, type: row.data_type }); }); res.json({ schema }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.post('/api/sync', async (req, res) => { if (!req.body) return res.status(400).json({ error: "Empty Body" }); const { users, debts, debtInstallments, incomes, dailyExpenses, paymentRecords, sinkingFunds, tasks, appSettings, qaScenarios, qaHistory, baConfigurations, aiAgents } = req.body; const targetUserId = users?.[0]?.id || debts?.[0]?.userId || incomes?.[0]?.userId; const client = await pool.connect(); try { await client.query('BEGIN'); 
    if (appSettings) { await client.query(\`INSERT INTO sync_data (collection_name, data) VALUES ('app_settings', $1) ON CONFLICT (collection_name) DO UPDATE SET data = EXCLUDED.data\`, [appSettings]); } 
    if (aiAgents?.length) { for (const a of aiAgents) { await client.query(\`INSERT INTO ai_agents (id, name, description, model, system_instruction, temperature, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, model = EXCLUDED.model, system_instruction = EXCLUDED.system_instruction, temperature = EXCLUDED.temperature, updated_at = EXCLUDED.updated_at\`, [a.id, a.name, a.description, a.model, a.systemInstruction, a.temperature || 0.7, a.updatedAt || new Date().toISOString()]); } }
    if (users?.length) { for (const u of users) { await client.query(\`INSERT INTO users (id, username, email, password, role, status, last_login, photo_url, session_token) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO UPDATE SET last_login = EXCLUDED.last_login, photo_url = EXCLUDED.photo_url, status = EXCLUDED.status, password = CASE WHEN EXCLUDED.password <> '' THEN EXCLUDED.password ELSE users.password END, session_token = COALESCE(EXCLUDED.session_token, users.session_token)\`, [u.id, u.username, u.email, u.password || '', u.role, u.status, u.lastLogin, u.photoUrl, u.sessionToken || null]); } } 
    if (debts?.length) { for (const d of debts) { await client.query(\`INSERT INTO debts (id, user_id, name, type, original_principal, total_liability, monthly_payment, remaining_principal, interest_rate, start_date, end_date, due_date, bank_name, interest_strategy, step_up_schedule) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, remaining_principal = EXCLUDED.remaining_principal, monthly_payment = EXCLUDED.monthly_payment, interest_rate = EXCLUDED.interest_rate, step_up_schedule = EXCLUDED.step_up_schedule, start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, due_date = EXCLUDED.due_date, interest_strategy = EXCLUDED.interest_strategy\`, [d.id, d.userId, d.name, d.type, d.originalPrincipal || 0, d.totalLiability || 0, d.monthlyPayment || 0, d.remainingPrincipal || 0, d.interestRate || 0, d.startDate, d.endDate, d.dueDate || 1, d.bankName, d.interestStrategy, JSON.stringify(d.stepUpSchedule || [])]); } } 
    if (debtInstallments?.length) { for (const i of debtInstallments) { await client.query(\`INSERT INTO debt_installments (id, debt_id, user_id, period, due_date, amount, principal_part, interest_part, remaining_balance, status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes\`, [i.id, i.debtId, i.userId, i.period, i.dueDate, i.amount || 0, i.principalPart || 0, i.interestPart || 0, i.remainingBalance || 0, i.status, i.notes || null]); } } 
    if (incomes?.length) { for (const i of incomes) { await client.query(\`INSERT INTO incomes (id, user_id, source, amount, type, frequency, date_received, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount, source = EXCLUDED.source, notes = EXCLUDED.notes, date_received = EXCLUDED.date_received\`, [i.id, i.userId, i.source, i.amount || 0, i.type, i.frequency, i.dateReceived, i.notes || null]); } } 
    if (dailyExpenses?.length) { for (const e of dailyExpenses) { await client.query(\`INSERT INTO daily_expenses (id, user_id, date, title, amount, category, notes, allocation_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, amount = EXCLUDED.amount, category = EXCLUDED.category, date = EXCLUDED.date, notes = EXCLUDED.notes, allocation_id = EXCLUDED.allocation_id\`, [e.id, e.userId, e.date, e.title, e.amount || 0, e.category, e.notes || '', e.allocationId || null]); } } 
    if (tasks?.length) { for (const t of tasks) { await client.query(\`INSERT INTO tasks (id, user_id, title, category, status, due_date, context) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, title = EXCLUDED.title, due_date = EXCLUDED.due_date\`, [t.id, t.userId, t.title, t.category, t.status, t.dueDate, t.context]); } } 
    if (sinkingFunds?.length) { for (const s of sinkingFunds) { await client.query(\`INSERT INTO sinking_funds (id, user_id, name, target_amount, current_amount, deadline, icon, color) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET current_amount = EXCLUDED.current_amount, target_amount = EXCLUDED.target_amount, deadline = EXCLUDED.deadline\`, [s.id, s.userId, s.name, s.targetAmount || 0, s.currentAmount || 0, s.deadline, s.icon, s.color]); } } 
    if (paymentRecords?.length) { for (const p of paymentRecords) { await client.query(\`INSERT INTO payment_records (id, debt_id, user_id, amount, paid_date, source_bank, status) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING\`, [p.id || \`pay-\${Date.now()}\`, p.debtId, p.userId, p.amount || 0, p.paidDate, p.sourceBank, p.status]); } } 
    if (qaScenarios?.length) { for (const q of qaScenarios) { await client.query(\`INSERT INTO qa_scenarios (id, name, category, type, target, method, payload, description, expected_status, is_negative_case, created_at, last_run, last_status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (id) DO UPDATE SET last_run = EXCLUDED.last_run, last_status = EXCLUDED.last_status, payload = EXCLUDED.payload\`, [q.id, q.name, q.category, q.type, q.target, q.method, q.payload, q.description, q.expectedStatus, q.isNegativeCase, q.createdAt, q.lastRun, q.lastStatus]); } } 
    if (qaHistory?.length) { for (const h of qaHistory) { await client.query(\`INSERT INTO qa_history (id, scenario_id, timestamp, status, result_message, duration_ms) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING\`, [h.id, h.scenarioId, h.timestamp, h.status, h.resultMessage, h.durationMs]); } } 
    if (baConfigurations?.length) { for (const b of baConfigurations) { await client.query(\`INSERT INTO ba_configurations (id, type, data, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at\`, [b.id, b.type, b.data, b.updatedAt]); } } 
    await client.query('COMMIT'); res.json({ message: "Sync Success", userId: targetUserId }); } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.get('/api/sync', async (req, res) => { const { userId } = req.query; if (!userId) return res.status(400).json({ error: "Missing userId" }); const client = await pool.connect(); try { 
    const users = await client.query('SELECT * FROM users WHERE id = $1', [userId]); 
    const debts = await client.query('SELECT * FROM debts WHERE user_id = $1', [userId]); 
    const installments = await client.query('SELECT * FROM debt_installments WHERE user_id = $1', [userId]); 
    const incomes = await client.query('SELECT * FROM incomes WHERE user_id = $1', [userId]); 
    const expenses = await client.query('SELECT * FROM daily_expenses WHERE user_id = $1', [userId]); 
    const tasks = await client.query('SELECT * FROM tasks WHERE user_id = $1', [userId]); 
    const funds = await client.query('SELECT * FROM sinking_funds WHERE user_id = $1', [userId]); 
    const payments = await client.query('SELECT * FROM payment_records WHERE user_id = $1', [userId]); 
    const scenarios = await client.query('SELECT * FROM qa_scenarios'); 
    const history = await client.query('SELECT * FROM qa_history ORDER BY timestamp DESC LIMIT 100'); 
    const baConfigs = await client.query('SELECT * FROM ba_configurations'); 
    const aiAgents = await client.query('SELECT * FROM ai_agents');
    const appSettings = await client.query("SELECT data FROM sync_data WHERE collection_name = 'app_settings' LIMIT 1");
    
    res.json({ 
        users: users.rows.map(u => ({ ...u, lastLogin: u.last_login, photoUrl: u.photo_url, sessionToken: u.session_token })), 
        debts: debts.rows.map(d => ({ ...d, userId: d.user_id, originalPrincipal: Number(d.original_principal), totalLiability: Number(d.total_liability), monthlyPayment: Number(d.monthly_payment), remainingPrincipal: Number(d.remaining_principal), interestRate: Number(d.interest_rate), startDate: toISODate(d.start_date), endDate: toISODate(d.end_date), dueDate: d.due_date, bankName: d.bank_name, interestStrategy: d.interest_strategy, stepUpSchedule: d.step_up_schedule })), 
        debtInstallments: installments.rows.map(i => ({ ...i, debtId: i.debt_id, userId: i.user_id, dueDate: toISODate(i.due_date), amount: Number(i.amount), principalPart: Number(i.principal_part), interestPart: Number(i.interest_part), remainingBalance: Number(i.remaining_balance) })), 
        incomes: incomes.rows.map(i => ({ ...i, userId: i.user_id, amount: Number(i.amount), dateReceived: toISODate(i.date_received) })), 
        dailyExpenses: expenses.rows.map(e => ({ ...e, userId: e.user_id, amount: Number(e.amount), allocationId: e.allocation_id, date: toISODate(e.date) })), 
        tasks: tasks.rows.map(t => ({ ...t, userId: t.user_id, dueDate: toISODate(t.due_date) })), 
        sinkingFunds: funds.rows.map(s => ({ ...s, userId: s.user_id, targetAmount: Number(s.target_amount), currentAmount: Number(s.current_amount), deadline: toISODate(s.deadline) })), 
        paymentRecords: payments.rows.map(p => ({ ...p, userId: p.user_id, debtId: p.debt_id, amount: Number(p.amount), paidDate: toISODate(p.paid_date), sourceBank: p.source_bank })), 
        qaScenarios: scenarios.rows.map(s => ({ ...s, expectedStatus: s.expected_status, isNegativeCase: s.is_negative_case, createdAt: s.created_at, lastRun: s.last_run, lastStatus: s.last_status })), 
        qaHistory: history.rows.map(h => ({ ...h, scenarioId: h.scenario_id, resultMessage: h.result_message, durationMs: h.duration_ms })), 
        baConfigurations: baConfigs.rows.map(b => ({ ...b, updatedAt: b.updated_at })),
        aiAgents: aiAgents.rows.map(a => ({ id: a.id, name: a.name, description: a.description, model: a.model, systemInstruction: a.system_instruction, temperature: Number(a.temperature), updatedAt: a.updated_at })),
        appSettings: appSettings.rows.length > 0 ? appSettings.rows[0].data : null
    }); 
} catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.delete('/api/debts/:id', async (req, res) => { const { id } = req.params; const client = await pool.connect(); try { await client.query('DELETE FROM debts WHERE id = $1', [id]); res.json({ message: "Deleted" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.delete('/api/incomes/:id', async (req, res) => { const { id } = req.params; const client = await pool.connect(); try { await client.query('DELETE FROM incomes WHERE id = $1', [id]); res.json({ message: "Deleted" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });
app.delete('/api/daily-expenses/:id', async (req, res) => { const { id } = req.params; const client = await pool.connect(); try { await client.query('DELETE FROM daily_expenses WHERE id = $1', [id]); res.json({ message: "Deleted" }); } catch (e) { res.status(500).json({ error: e.message }); } finally { client.release(); } });

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log('🚀 Paydone Backend running on port ' + PORT));
`;
