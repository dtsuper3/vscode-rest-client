import { useState, useEffect } from 'react';
import { Play, Plus, Trash2, Send, History, Globe, Code2, X, Folder, FolderOpen, Save } from 'lucide-react';

// Define the shape of our vsCode api
declare global {
  interface Window {
    acquireVsCodeApi: () => any;
  }
}

const vscode = window.acquireVsCodeApi();

interface SavedRequest {
  id: string;
  name: string;
  method: string;
  url: string;
  params: any[];
  headers: any[];
  body: string;
  authType: string;
  bearerToken: string;
  basicUser: string;
  basicPass: string;
}

interface Collection {
  id: string;
  name: string;
  requests: SavedRequest[];
  expanded?: boolean;
}

function App() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('{{baseUrl}}/todos/1');
  const [activeTab, setActiveTab] = useState('Params');
  const [response, setResponse] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Key-value state for Params and Headers
  const [params, setParams] = useState([{ key: '', value: '', enabled: true }]);
  const [headers, setHeaders] = useState([{ key: 'Content-Type', value: 'application/json', enabled: true }]);
  const [body, setBody] = useState('{\n  \n}');

  // Advanced: Auth
  const [authType, setAuthType] = useState('none');
  const [bearerToken, setBearerToken] = useState('');
  const [basicUser, setBasicUser] = useState('');
  const [basicPass, setBasicPass] = useState('');

  // Advanced: History, Environments, Collections
  const [history, setHistory] = useState<any[]>([]);
  const [sidebarTab, setSidebarTab] = useState<'Collections' | 'History' | 'Env'>('Collections');
  const [envs, setEnvs] = useState([{ key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', enabled: true }]);
  const [collections, setCollections] = useState<Collection[]>([{ id: 'c1', name: 'My First Collection', requests: [], expanded: true }]);

  // Modals
  const [showSnippet, setShowSnippet] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveReqName, setSaveReqName] = useState('');
  const [saveColId, setSaveColId] = useState('c1');
  const [newColName, setNewColName] = useState('');

  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      const message = event.data;
      switch (message.command) {
        case 'loadState':
          if (message.state.collections) setCollections(message.state.collections);
          if (message.state.history) setHistory(message.state.history);
          if (message.state.envs) setEnvs(message.state.envs);
          break;
        case 'response':
          setResponse(message.data);
          setLoading(false);
          break;
        case 'responseError':
          setResponse({ error: message.error });
          setLoading(false);
          break;
      }
    };

    window.addEventListener('message', messageHandler);
    vscode.postMessage({ command: 'ready' });
    return () => window.removeEventListener('message', messageHandler);
  }, []);

  // Save state whenever these change
  useEffect(() => {
    vscode.postMessage({ 
      command: 'saveState', 
      state: { collections, history, envs } 
    });
  }, [collections, history, envs]);

  const applyEnvs = (str: string) => {
    let result = str;
    envs.forEach(e => {
      if (e.enabled && e.key) {
        result = result.replace(new RegExp(`{{${e.key}}}`, 'g'), e.value);
      }
    });
    return result;
  };

  const getFinalConfig = () => {
    const finalUrl = applyEnvs(url);

    const paramsObj = params.reduce((acc, curr) => {
      if (curr.enabled && curr.key) acc[applyEnvs(curr.key)] = applyEnvs(curr.value);
      return acc;
    }, {} as Record<string, string>);

    const headersObj = headers.reduce((acc, curr) => {
      if (curr.enabled && curr.key) acc[applyEnvs(curr.key)] = applyEnvs(curr.value);
      return acc;
    }, {} as Record<string, string>);

    if (authType === 'bearer' && bearerToken) {
      headersObj['Authorization'] = `Bearer ${applyEnvs(bearerToken)}`;
    } else if (authType === 'basic' && (basicUser || basicPass)) {
      headersObj['Authorization'] = `Basic ${btoa(applyEnvs(basicUser) + ':' + applyEnvs(basicPass))}`;
    }

    let parsedBody = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      try {
        parsedBody = body ? JSON.parse(applyEnvs(body)) : undefined;
      } catch (e) {
        parsedBody = applyEnvs(body);
      }
    }

    return { finalUrl, paramsObj, headersObj, parsedBody };
  };

  const handleSend = () => {
    setLoading(true);
    setResponse(null);

    const { finalUrl, paramsObj, headersObj, parsedBody } = getFinalConfig();

    setHistory(prev => [{ method, url: finalUrl, time: new Date().toLocaleTimeString() }, ...prev]);

    vscode.postMessage({
      command: 'executeRequest',
      request: {
        method,
        url: finalUrl,
        headers: headersObj,
        params: paramsObj,
        body: parsedBody,
      }
    });
  };

  const handleSaveRequest = () => {
    if (!saveReqName) return;

    let targetColId = saveColId;
    let newCollections = [...collections];

    // Create new collection if asked
    if (targetColId === 'NEW' && newColName) {
      targetColId = 'c' + Date.now();
      newCollections.push({
        id: targetColId,
        name: newColName,
        requests: [],
        expanded: true
      });
    }

    const newReq: SavedRequest = {
      id: 'r' + Date.now(),
      name: saveReqName,
      method, url, params: [...params], headers: [...headers], body,
      authType, bearerToken, basicUser, basicPass
    };

    const colIndex = newCollections.findIndex(c => c.id === targetColId);
    if (colIndex !== -1) {
      newCollections[colIndex].requests.push(newReq);
      newCollections[colIndex].expanded = true;
    }

    setCollections(newCollections);
    setShowSaveModal(false);
    setSaveReqName('');
    setNewColName('');
  };

  const loadSavedRequest = (req: SavedRequest) => {
    setMethod(req.method);
    setUrl(req.url);
    setParams(req.params);
    setHeaders(req.headers);
    setBody(req.body);
    setAuthType(req.authType);
    setBearerToken(req.bearerToken || '');
    setBasicUser(req.basicUser || '');
    setBasicPass(req.basicPass || '');
  };

  const toggleCollection = (id: string) => {
    setCollections(collections.map(c => c.id === id ? { ...c, expanded: !c.expanded } : c));
  };

  const generateCurlSnippet = () => {
    const { finalUrl, paramsObj, headersObj, parsedBody } = getFinalConfig();

    let urlWithParams = finalUrl;
    const searchParams = new URLSearchParams(paramsObj).toString();
    if (searchParams) {
      urlWithParams += (urlWithParams.includes('?') ? '&' : '?') + searchParams;
    }

    let curl = `curl --request ${method} \\\n  --url '${urlWithParams}'`;

    Object.entries(headersObj).forEach(([k, v]) => {
      curl += ` \\\n  --header '${k}: ${v}'`;
    });

    if (parsedBody && method !== 'GET' && method !== 'HEAD') {
      curl += ` \\\n  --data '${JSON.stringify(parsedBody)}'`;
    }

    return curl;
  };

  const renderKeyValueEditor = (items: any[], setItems: (items: any[]) => void) => {
    return (
      <div className="flex flex-col gap-2 p-2">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={item.enabled}
              onChange={(e) => {
                const newItems = [...items];
                newItems[index].enabled = e.target.checked;
                setItems(newItems);
              }}
              className="accent-primary"
            />
            <input
              className="flex-1 bg-input border border-input-border p-1 text-sm outline-none focus:border-primary"
              placeholder="Key"
              value={item.key}
              onChange={(e) => {
                const newItems = [...items];
                newItems[index].key = e.target.value;
                setItems(newItems);
              }}
            />
            <input
              className="flex-1 bg-input border border-input-border p-1 text-sm outline-none focus:border-primary"
              placeholder="Value"
              value={item.value}
              onChange={(e) => {
                const newItems = [...items];
                newItems[index].value = e.target.value;
                setItems(newItems);
              }}
            />
            <button
              className="p-1 hover:bg-secondary rounded text-gray-400 hover:text-red-400"
              onClick={() => {
                const newItems = items.filter((_, i) => i !== index);
                setItems(newItems.length ? newItems : [{ key: '', value: '', enabled: true }]);
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <button
          className="self-start mt-2 text-sm flex items-center gap-1 text-primary hover:text-primary-hover"
          onClick={() => setItems([...items, { key: '', value: '', enabled: true }])}
        >
          <Plus size={16} /> Add Row
        </button>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background text-foreground text-sm font-sans">

      {/* Top Bar */}
      <div className="flex p-4 gap-2 border-b border-border bg-secondary/30 items-center">
        <select
          className="bg-input border border-input-border p-2 font-bold focus:outline-none focus:border-primary w-28"
          value={method}
          onChange={e => setMethod(e.target.value)}
        >
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].map(m => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <input
          type="text"
          className="flex-1 bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
          placeholder="Enter request URL (use {{var}} for environment variables)"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSend()}
        />
        <button
          className="bg-primary hover:bg-primary-hover text-white px-6 py-2 flex items-center gap-2 font-semibold transition-colors disabled:opacity-50"
          onClick={handleSend}
          disabled={loading}
        >
          {loading ? 'Sending...' : <><Send size={16} /> Send</>}
        </button>
        <button
          className="bg-secondary hover:bg-secondary-hover px-4 py-2 flex items-center gap-2 font-semibold border border-border transition-colors"
          onClick={() => setShowSaveModal(true)}
          title="Save Request"
        >
          <Save size={16} /> Save
        </button>
        <button
          className="bg-secondary hover:bg-secondary-hover px-4 py-2 flex items-center gap-2 font-semibold border border-border transition-colors"
          onClick={() => setShowSnippet(true)}
          title="Code Snippet"
        >
          <Code2 size={16} /> Snippet
        </button>
      </div>

      <div className="flex-1 flex overflow-hidden">

        {/* Left Sidebar - Collections, History & Envs */}
        <div className="w-64 border-r border-border bg-secondary/10 flex flex-col hidden md:flex">
          <div className="flex border-b border-border text-xs">
            <button
              className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${sidebarTab === 'Collections' ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
              onClick={() => setSidebarTab('Collections')}
            >
              <Folder size={14} /> Colls
            </button>
            <button
              className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${sidebarTab === 'History' ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
              onClick={() => setSidebarTab('History')}
            >
              <History size={14} /> Hist
            </button>
            <button
              className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${sidebarTab === 'Env' ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
              onClick={() => setSidebarTab('Env')}
            >
              <Globe size={14} /> Env
            </button>
          </div>
          <div className="flex-1 overflow-auto p-2">
            {sidebarTab === 'Collections' && (
              <div className="flex flex-col gap-2">
                {collections.map(col => (
                  <div key={col.id} className="flex flex-col">
                    <div
                      className="flex items-center gap-2 font-semibold p-1 cursor-pointer hover:bg-secondary rounded text-sm text-foreground"
                      onClick={() => toggleCollection(col.id)}
                    >
                      {col.expanded ? <FolderOpen size={16} className="text-primary" /> : <Folder size={16} className="text-primary" />}
                      {col.name}
                    </div>
                    {col.expanded && (
                      <div className="ml-4 flex flex-col gap-1 mt-1 border-l border-border pl-2">
                        {col.requests.length === 0 && <span className="text-xs text-gray-500 italic">Empty collection</span>}
                        {col.requests.map(req => (
                          <div
                            key={req.id}
                            className="flex items-center gap-2 p-1 cursor-pointer hover:bg-secondary rounded text-xs text-gray-300"
                            onClick={() => loadSavedRequest(req)}
                          >
                            <span className={`font-bold ${req.method === 'GET' ? 'text-green-400' : req.method === 'POST' ? 'text-yellow-400' : req.method === 'DELETE' ? 'text-red-400' : 'text-blue-400'}`}>
                              {req.method}
                            </span>
                            <span className="truncate flex-1">{req.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {sidebarTab === 'History' && (
              <div className="flex flex-col gap-1">
                {history.map((h, i) => (
                  <div key={i} className="p-2 border border-border bg-background rounded flex flex-col gap-1 text-xs cursor-pointer hover:border-primary" onClick={() => { setMethod(h.method); setUrl(h.url); }}>
                    <div className="flex justify-between font-bold">
                      <span className={h.method === 'GET' ? 'text-green-400' : h.method === 'POST' ? 'text-yellow-400' : h.method === 'DELETE' ? 'text-red-400' : 'text-blue-400'}>{h.method}</span>
                      <span className="text-gray-500 font-normal">{h.time}</span>
                    </div>
                    <div className="truncate text-gray-400">{h.url}</div>
                  </div>
                ))}
                {history.length === 0 && <div className="p-4 text-center text-gray-500">No history yet</div>}
              </div>
            )}
            {sidebarTab === 'Env' && (
              <div className="text-xs">
                <div className="mb-2 text-gray-400 p-1">Variables accessible via {'{{var}}'}</div>
                {renderKeyValueEditor(envs, setEnvs)}
              </div>
            )}
          </div>
        </div>

        {/* Main Content Area - Split Panel */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-w-0">

          {/* Request Config Area */}
          <div className="flex-1 flex flex-col border-r border-border min-w-0">
            <div className="flex border-b border-border bg-secondary/20">
              {['Params', 'Headers', 'Body', 'Auth'].map(tab => (
                <button
                  key={tab}
                  className={`px-4 py-2 border-b-2 transition-colors ${activeTab === tab ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-2">
              {activeTab === 'Params' && renderKeyValueEditor(params, setParams)}
              {activeTab === 'Headers' && renderKeyValueEditor(headers, setHeaders)}
              {activeTab === 'Body' && (
                <textarea
                  className="w-full h-full bg-input border border-input-border p-3 font-mono text-xs outline-none focus:border-primary resize-none"
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  spellCheck="false"
                />
              )}
              {activeTab === 'Auth' && (
                <div className="flex flex-col gap-4 p-4">
                  <select
                    className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary w-48"
                    value={authType}
                    onChange={e => setAuthType(e.target.value)}
                  >
                    <option value="none">No Auth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="basic">Basic Auth</option>
                  </select>

                  {authType === 'bearer' && (
                    <div className="flex flex-col gap-2">
                      <label className="text-gray-400 text-xs font-bold">Token</label>
                      <input
                        type="text"
                        className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                        placeholder="Token"
                        value={bearerToken}
                        onChange={e => setBearerToken(e.target.value)}
                      />
                    </div>
                  )}

                  {authType === 'basic' && (
                    <div className="flex flex-col gap-2">
                      <label className="text-gray-400 text-xs font-bold">Username</label>
                      <input
                        type="text"
                        className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                        placeholder="Username"
                        value={basicUser}
                        onChange={e => setBasicUser(e.target.value)}
                      />
                      <label className="text-gray-400 text-xs font-bold mt-2">Password</label>
                      <input
                        type="password"
                        className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                        placeholder="Password"
                        value={basicPass}
                        onChange={e => setBasicPass(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Response Area */}
          <div className="flex-1 flex flex-col min-w-0 bg-secondary/10">
            <div className="flex items-center p-2 border-b border-border bg-secondary/20 gap-4 text-xs text-gray-400">
              <div className="font-semibold text-foreground">Response</div>
              {response && !response.error && (
                <>
                  <div className={`${response.status >= 200 && response.status < 300 ? 'text-green-500' : 'text-red-500'} font-bold`}>
                    {response.status} {response.statusText}
                  </div>
                  <div><span className="text-gray-500">Time:</span> {response.time} ms</div>
                </>
              )}
              {response && response.error && (
                <div className="text-red-500 font-bold">Error</div>
              )}
            </div>
            <div className="flex-1 overflow-auto p-4">
              {!response && !loading && (
                <div className="h-full flex items-center justify-center text-gray-500 flex-col gap-2">
                  <Play size={48} className="opacity-20" />
                  <p>Enter a URL and click Send to get a response</p>
                </div>
              )}
              {loading && (
                <div className="h-full flex items-center justify-center text-primary">
                  Loading...
                </div>
              )}
              {response && !response.error && (
                <pre className="font-mono text-xs overflow-x-auto text-green-300 bg-black/20 p-4 rounded">
                  {typeof response.data === 'object' ? JSON.stringify(response.data, null, 2) : response.data}
                </pre>
              )}
              {response && response.error && (
                <div className="text-red-400 bg-red-900/20 p-4 border border-red-900/50 rounded">
                  {response.error}
                </div>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Snippet Modal Overlay */}
      {showSnippet && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-background border border-border shadow-xl rounded w-full max-w-2xl flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-border">
              <h2 className="font-bold flex items-center gap-2"><Code2 size={18} /> Code Snippet</h2>
              <button onClick={() => setShowSnippet(false)} className="text-gray-400 hover:text-foreground"><X size={18} /></button>
            </div>
            <div className="p-4 flex-1 overflow-auto">
              <div className="text-xs text-gray-400 mb-2 font-bold">cURL</div>
              <pre className="font-mono text-xs bg-black/30 p-4 rounded text-green-300 whitespace-pre-wrap select-all">
                {generateCurlSnippet()}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Save Modal Overlay */}
      {showSaveModal && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-background border border-border shadow-xl rounded w-full max-w-md flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-border">
              <h2 className="font-bold flex items-center gap-2"><Save size={18} /> Save Request</h2>
              <button onClick={() => setShowSaveModal(false)} className="text-gray-400 hover:text-foreground"><X size={18} /></button>
            </div>
            <div className="p-4 flex flex-col gap-4">

              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-gray-400">Request Name</label>
                <input
                  type="text"
                  className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary"
                  placeholder="e.g. Get User Profile"
                  value={saveReqName}
                  onChange={e => setSaveReqName(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-gray-400">Save to Collection</label>
                <select
                  className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary"
                  value={saveColId}
                  onChange={e => setSaveColId(e.target.value)}
                >
                  {collections.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                  <option value="NEW">+ Create New Collection</option>
                </select>
              </div>

              {saveColId === 'NEW' && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-gray-400">New Collection Name</label>
                  <input
                    type="text"
                    className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary"
                    placeholder="e.g. User API"
                    value={newColName}
                    onChange={e => setNewColName(e.target.value)}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 mt-4">
                <button
                  className="px-4 py-2 hover:bg-secondary border border-border"
                  onClick={() => setShowSaveModal(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-4 py-2 bg-primary hover:bg-primary-hover text-white disabled:opacity-50"
                  onClick={handleSaveRequest}
                  disabled={!saveReqName || (saveColId === 'NEW' && !newColName)}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
