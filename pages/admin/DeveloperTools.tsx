
import React, { useState, useEffect } from 'react';
import { getConfig } from '../../services/mockDb';
import { Copy, Check, Server, Database, FileCode, Terminal, Cloud, Container, Settings, Lock, RefreshCw, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { GOLDEN_SERVER_JS } from '../../services/serverTemplate';

export default function DeveloperTools() {
  const [activeTab, setActiveTab] = useState<'cloudrun' | 'docker'>('cloudrun');
  const [copied, setCopied] = useState(false);
  const [dbCreds, setDbCreds] = useState({ dbUser: 'postgres', dbPass: 'password', dbName: 'paydone_db', connectionName: 'project:region:instance', geminiKey: 'AIza...' });
  
  // --- SMART SOURCE LOGIC ---
  const [serverContent, setServerContent] = useState(GOLDEN_SERVER_JS);
  const [sourceOrigin, setSourceOrigin] = useState<'local' | 'remote'>('local');
  const [isFetchingSource, setIsFetchingSource] = useState(false);
  const [configMissing, setConfigMissing] = useState(false);

  const navigate = useNavigate();
  const SPECIFIC_PROJECT_ID = 'gen-lang-client-0662447520';
  const SPECIFIC_REGION = 'asia-southeast2';

  useEffect(() => {
    const conf = getConfig();
    setDbCreds({
        dbUser: conf.dbUser || 'postgres',
        dbPass: conf.dbPass || 'Abasmallah_123',
        dbName: conf.dbName || 'paydone_db',
        connectionName: conf.gcpSqlInstance || 'gen-lang-client-0662447520:asia-southeast2:paydone201190',
        geminiKey: conf.geminiApiKey || 'AIzaSyA9-4kUk8CuGjue-9KUDBiaOSmq1INDnu8'
    });

    fetchLiveSource();
  }, []);

  const fetchLiveSource = async () => {
      setIsFetchingSource(true);
      setConfigMissing(false);
      try {
          const config = getConfig();
          
          // Use explicit source url if available, else construct
          let targetUrl = config.sourceCodeUrl;
          if (!targetUrl) {
             if (config.backendUrl) {
                 const baseUrl = config.backendUrl.replace(/\/$/, '');
                 targetUrl = `${baseUrl}/api/admin/source-code`;
             } else {
                 // No Config Found - Stop and Warn
                 setConfigMissing(true);
                 throw new Error("Backend Configuration Missing");
             }
          }

          console.log(`[DevTools] Fetching live source from: ${targetUrl}`);
          
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s Timeout

          const res = await fetch(targetUrl, { signal: controller.signal });
          clearTimeout(timeoutId);

          if (res.ok) {
              const text = await res.text();
              if (text && text.length > 500) { // Basic validation
                  setServerContent(text);
                  setSourceOrigin('remote');
                  console.log("[DevTools] Sync complete. Using Remote Source.");
              } else {
                  throw new Error("Source code empty or invalid");
              }
          } else {
              if (res.status === 403) throw new Error("Access Denied (403). Backend rejected request.");
              throw new Error(`HTTP Error ${res.status}`);
          }
      } catch (e) {
          console.warn("[DevTools] Failed to fetch live source. Using Local Golden Master.", e);
          setServerContent(GOLDEN_SERVER_JS);
          setSourceOrigin('local');
      } finally {
          setIsFetchingSource(false);
      }
  };

  const handleCopy = (text: string) => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const SERVICE_NAME = 'copy-of-finalpaydone-id-debt-consultant';
  
  const dockerfileContent = `
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build 
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --only=production
RUN npm install pg @google/generative-ai dotenv express cors
COPY --from=builder /app/dist ./public
COPY server.js .
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
`;

  // Dynamic Deploy Script using the Fetched Source
  const deployScript = `
export PROJECT_ID="${SPECIFIC_PROJECT_ID}"
export REGION="${SPECIFIC_REGION}"
export SERVICE_NAME="${SERVICE_NAME}"
export INSTANCE_CONNECTION_NAME="${dbCreds.connectionName}"

# 1. Config Project
gcloud config set project $PROJECT_ID

# 2. Prepare Source (Auto-Synced from ${sourceOrigin === 'remote' ? 'Live Server' : 'Local Template'})
cat > server.js << 'EOF'
${serverContent}
EOF

cat > Dockerfile << 'EOF'
${dockerfileContent}
EOF

# 3. Build & Deploy
gcloud builds submit --tag gcr.io/$PROJECT_ID/$SERVICE_NAME .
gcloud run deploy $SERVICE_NAME --image gcr.io/$PROJECT_ID/$SERVICE_NAME --platform managed --region $REGION --allow-unauthenticated --add-cloudsql-instances=$INSTANCE_CONNECTION_NAME --set-env-vars DB_USER="${dbCreds.dbUser}" --set-env-vars DB_PASS="${dbCreds.dbPass}" --set-env-vars DB_NAME="${dbCreds.dbName}" --set-env-vars INSTANCE_UNIX_SOCKET="/cloudsql/$INSTANCE_CONNECTION_NAME" --project $PROJECT_ID
`;

  const getCurrentContent = () => activeTab === 'docker' ? `#### server.js (${sourceOrigin.toUpperCase()})\n${serverContent}` : deployScript;

  return (
    <div className="space-y-6 h-full flex flex-col">
      <div className="flex flex-col gap-4">
        <div className="flex justify-between items-start">
            <div>
                <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <Cloud className="text-brand-600" /> Cloud Deployment
                </h2>
                <p className="text-slate-500 text-sm mt-1">Smart Deployer dengan proteksi fitur eksisting.</p>
            </div>
            
            {/* SOURCE STATUS INDICATOR */}
            <div className={`px-4 py-2 rounded-xl border flex items-center gap-3 shadow-sm ${sourceOrigin === 'remote' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                {isFetchingSource ? (
                    <>
                        <RefreshCw size={16} className="animate-spin text-slate-500"/>
                        <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-600">Scanning Live Server...</span>
                            <span className="text-[10px] text-slate-400">Memastikan integritas kode...</span>
                        </div>
                    </>
                ) : sourceOrigin === 'remote' ? (
                    <>
                        <div className="bg-green-200 p-1.5 rounded-full"><CheckCircle2 size={16} className="text-green-700"/></div>
                        <div className="flex flex-col">
                            <span className="text-xs font-bold">Live Source Loaded</span>
                            <span className="text-[10px] opacity-80">Aman. Fitur backend terjaga.</span>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="bg-amber-200 p-1.5 rounded-full"><AlertTriangle size={16} className="text-amber-700"/></div>
                        <div className="flex flex-col">
                            <span className="text-xs font-bold">Using Local Template</span>
                            {configMissing ? (
                                <Link to="/admin/master" className="text-[10px] underline font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1">
                                    Setup Config <ArrowRight size={10}/>
                                </Link>
                            ) : (
                                <span className="text-[10px] opacity-80">Backend unreachable.</span>
                            )}
                        </div>
                        <button onClick={fetchLiveSource} className="ml-2 p-1 hover:bg-amber-200 rounded" title="Retry Fetch"><RefreshCw size={12}/></button>
                    </>
                )}
            </div>
        </div>

        <div className="flex justify-end">
            <button onClick={() => handleCopy(getCurrentContent())} className="flex items-center gap-2 px-6 py-2.5 font-bold rounded-lg border bg-slate-900 text-white hover:bg-slate-800 transition shadow-lg">
                {copied ? <Check size={18} /> : <Copy size={18} />} 
                Copy {activeTab === 'cloudrun' ? 'Deploy Script' : 'Server Code'}
            </button>
        </div>
      </div>

      <div className="flex border-b bg-white rounded-t-xl px-2">
          <button onClick={() => setActiveTab('cloudrun')} className={`flex items-center gap-2 px-6 py-4 text-sm font-bold border-b-2 ${activeTab === 'cloudrun' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
              <Terminal size={18} /> Deploy Script
          </button>
          <button onClick={() => setActiveTab('docker')} className={`flex items-center gap-2 px-6 py-4 text-sm font-bold border-b-2 ${activeTab === 'docker' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
              <Container size={18} /> Server Code Preview
          </button>
      </div>

      <div className="flex-1 bg-slate-900 rounded-b-xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col min-h-0 relative">
          <div className="flex-1 overflow-auto p-6 custom-scrollbar">
              <pre className="font-mono text-sm leading-relaxed text-blue-100"><code>{getCurrentContent()}</code></pre>
          </div>
      </div>
    </div>
  );
}
