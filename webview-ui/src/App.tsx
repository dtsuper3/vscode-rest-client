import { useState, useEffect } from 'react';
import { Play, Plus, Trash2, Send, History, Globe, Code2, X, Folder, FolderOpen, Save, ChevronRight, ChevronDown, FolderPlus, Pencil, Check, Upload, Cookie } from 'lucide-react';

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
  cookies: any[];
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
  children: Collection[];
  expanded?: boolean;
}

interface CookieJarEntry {
  domain: string;
  name: string;
  value: string;
  path: string;
  expires?: string;
  httpOnly?: boolean;
  secure?: boolean;
  enabled: boolean;
}

interface RequestTab extends SavedRequest {
  response: any;
  loading: boolean;
  activeConfigTab: string;
}

const createBlankTab = (): RequestTab => ({
  id: 't' + Date.now() + Math.random().toString(36).substr(2, 9),
  name: 'Untitled Request',
  method: 'GET',
  url: '{{baseUrl}}/todos/1',
  params: [{ key: '', value: '', enabled: true }],
  headers: [{ key: 'Content-Type', value: 'application/json', enabled: true }],
  cookies: [{ key: '', value: '', enabled: true }],
  body: '{\n  \n}',
  authType: 'none',
  bearerToken: '',
  basicUser: '',
  basicPass: '',
  response: null,
  loading: false,
  activeConfigTab: 'Params'
});

// Parse Postman Collection v2.0/v2.1 into our Collection format
function parsePostmanCollection(data: any): Collection | null {
  try {
    const info = data.info;
    if (!info || !data.item) return null;

    const genId = () => 'c' + Date.now() + Math.random().toString(36).substr(2, 7);

    const parseRequest = (item: any): SavedRequest | null => {
      const req = item.request;
      if (!req) return null;

      const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET';

      // Parse URL - can be string or object
      let url = '';
      if (typeof req.url === 'string') {
        url = req.url;
      } else if (req.url?.raw) {
        url = req.url.raw;
      }

      // Parse headers
      const headers: any[] = (req.header || []).map((h: any) => ({
        key: h.key || '',
        value: h.value || '',
        enabled: !h.disabled
      }));
      if (headers.length === 0) {
        headers.push({ key: '', value: '', enabled: true });
      }

      // Parse query params
      const params: any[] = (req.url?.query || []).map((q: any) => ({
        key: q.key || '',
        value: q.value || '',
        enabled: !q.disabled
      }));
      if (params.length === 0) {
        params.push({ key: '', value: '', enabled: true });
      }

      // Parse body
      let body = '';
      if (req.body) {
        if (req.body.mode === 'raw' && req.body.raw) {
          body = req.body.raw;
        } else if (req.body.mode === 'urlencoded') {
          const obj: Record<string, string> = {};
          (req.body.urlencoded || []).forEach((p: any) => { obj[p.key] = p.value; });
          body = JSON.stringify(obj, null, 2);
        } else if (req.body.mode === 'formdata') {
          const obj: Record<string, string> = {};
          (req.body.formdata || []).forEach((p: any) => { if (p.type === 'text') obj[p.key] = p.value; });
          body = JSON.stringify(obj, null, 2);
        }
      }

      // Parse auth
      let authType = 'none';
      let bearerToken = '';
      let basicUser = '';
      let basicPass = '';
      const auth = req.auth || data.auth;
      if (auth) {
        if (auth.type === 'bearer') {
          authType = 'bearer';
          const tokenEntry = (auth.bearer || []).find((b: any) => b.key === 'token');
          bearerToken = tokenEntry?.value || '';
        } else if (auth.type === 'basic') {
          authType = 'basic';
          const userEntry = (auth.basic || []).find((b: any) => b.key === 'username');
          const passEntry = (auth.basic || []).find((b: any) => b.key === 'password');
          basicUser = userEntry?.value || '';
          basicPass = passEntry?.value || '';
        }
      }

      return {
        id: 'r' + Date.now() + Math.random().toString(36).substr(2, 7),
        name: item.name || 'Unnamed Request',
        method,
        url,
        params,
        headers,
        cookies: [{ key: '', value: '', enabled: true }],
        body,
        authType,
        bearerToken,
        basicUser,
        basicPass
      };
    };

    const parseFolder = (item: any): Collection => {
      const col: Collection = {
        id: genId(),
        name: item.name || 'Unnamed Folder',
        requests: [],
        children: [],
        expanded: true
      };

      if (Array.isArray(item.item)) {
        for (const child of item.item) {
          if (child.item && Array.isArray(child.item)) {
            // It's a subfolder
            col.children.push(parseFolder(child));
          } else {
            // It's a request
            const req = parseRequest(child);
            if (req) col.requests.push(req);
          }
        }
      }

      return col;
    };

    // Root collection
    const rootCol: Collection = {
      id: genId(),
      name: info.name || 'Imported Collection',
      requests: [],
      children: [],
      expanded: true
    };

    for (const item of data.item) {
      if (item.item && Array.isArray(item.item)) {
        rootCol.children.push(parseFolder(item));
      } else {
        const req = parseRequest(item);
        if (req) rootCol.requests.push(req);
      }
    }

    return rootCol;
  } catch {
    return null;
  }
}

interface CollectionNodeProps {
  col: Collection;
  depth: number;
  toggleCollection: (id: string) => void;
  addSubfolder: (parentId: string) => void;
  deleteCollection: (id: string) => void;
  deleteRequest: (colId: string, reqId: string) => void;
  startRename: (id: string, name: string) => void;
  renamingFolderId: string | null;
  renameValue: string;
  setRenameValue: (v: string) => void;
  finishRename: () => void;
  handleNewTab: (req?: Partial<RequestTab>) => void;
}

function CollectionNode({
  col, depth, toggleCollection, addSubfolder, deleteCollection, deleteRequest,
  startRename, renamingFolderId, renameValue, setRenameValue, finishRename, handleNewTab
}: CollectionNodeProps) {
  const isRenaming = renamingFolderId === col.id;

  return (
    <div className="flex flex-col">
      <div
        className="flex items-center justify-between p-1 cursor-pointer hover:bg-secondary rounded text-sm text-foreground group"
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
      >
        <div className="flex items-center gap-1 font-semibold flex-1 min-w-0" onClick={() => toggleCollection(col.id)}>
          {col.expanded ? <ChevronDown size={14} className="shrink-0 text-gray-400" /> : <ChevronRight size={14} className="shrink-0 text-gray-400" />}
          {col.expanded ? <FolderOpen size={16} className="shrink-0 text-primary" /> : <Folder size={16} className="shrink-0 text-primary" />}
          {isRenaming ? (
            <input
              className="bg-input border border-primary p-0.5 text-xs outline-none flex-1 min-w-0"
              value={renameValue}
              onChange={e => setRenameValue(e.target.value)}
              onBlur={finishRename}
              onKeyDown={e => { if (e.key === 'Enter') finishRename(); if (e.key === 'Escape') { finishRename(); } }}
              autoFocus
              onClick={e => e.stopPropagation()}
            />
          ) : (
            <span className="truncate text-xs">{col.name}</span>
          )}
        </div>
        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity shrink-0">
          {isRenaming ? (
            <button className="p-1 hover:bg-background rounded text-green-400" onClick={(e) => { e.stopPropagation(); finishRename(); }} title="Confirm">
              <Check size={12} />
            </button>
          ) : (
            <>
              <button
                className="p-1 hover:bg-background rounded text-gray-400 hover:text-primary"
                onClick={(e) => { e.stopPropagation(); addSubfolder(col.id); }}
                title="Add Subfolder"
              >
                <FolderPlus size={12} />
              </button>
              <button
                className="p-1 hover:bg-background rounded text-gray-400 hover:text-primary"
                onClick={(e) => { e.stopPropagation(); handleNewTab({ name: 'New Request' }); }}
                title="Add Request"
              >
                <Plus size={12} />
              </button>
              <button
                className="p-1 hover:bg-background rounded text-gray-400 hover:text-blue-400"
                onClick={(e) => { e.stopPropagation(); startRename(col.id, col.name); }}
                title="Rename"
              >
                <Pencil size={12} />
              </button>
              <button
                className="p-1 hover:bg-background rounded text-gray-400 hover:text-red-400"
                onClick={(e) => { e.stopPropagation(); deleteCollection(col.id); }}
                title="Delete"
              >
                <Trash2 size={12} />
              </button>
            </>
             )}
            {sidebarTab === 'CookieJar' && (
              <div className="text-xs">
                <div className="flex items-center justify-between mb-2 p-1">
                  <span className="text-gray-400">Auto-capture cookies</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCaptureEnabled}
                      onChange={(e) => setAutoCaptureEnabled(e.target.checked)}
                      className="accent-primary"
                    />
                    <span className="text-gray-400">{autoCaptureEnabled ? 'On' : 'Off'}</span>
                  </label>
                </div>
                {cookieJar.length === 0 ? (
                  <div className="p-4 text-center text-gray-500">
                    <Cookie size={24} className="mx-auto mb-2 opacity-30" />
                    <p>No cookies stored</p>
                    <p className="mt-1 text-gray-600">Cookies from API responses will appear here automatically</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {/* Group by domain */}
                    {Array.from(new Set(cookieJar.map(c => c.domain))).map(domain => (
                      <div key={domain} className="border border-border rounded bg-background">
                        <div className="flex items-center justify-between p-2 border-b border-border bg-secondary/30">
                          <span className="font-semibold text-foreground truncate flex-1">{domain}</span>
                          <button
                            className="p-0.5 hover:bg-secondary rounded text-gray-400 hover:text-red-400"
                            onClick={() => setCookieJar(prev => prev.filter(c => c.domain !== domain))}
                            title="Remove all cookies for this domain"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <div className="flex flex-col">
                          {cookieJar.filter(c => c.domain === domain).map((cookie, i) => (
                            <div key={`${cookie.name}-${cookie.path}-${i}`} className="flex items-center gap-1.5 p-1.5 border-b border-border last:border-b-0 hover:bg-secondary/20">
                              <input
                                type="checkbox"
                                checked={cookie.enabled}
                                onChange={() => {
                                  setCookieJar(prev => prev.map(c =>
                                    c.domain === cookie.domain && c.name === cookie.name && c.path === cookie.path
                                      ? { ...c, enabled: !c.enabled }
                                      : c
                                  ));
                                }}
                                className="accent-primary shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="font-semibold text-primary truncate">{cookie.name}</span>
                                  {cookie.httpOnly && <span className="text-[10px] px-1 bg-yellow-900/30 text-yellow-400 rounded">H</span>}
                                  {cookie.secure && <span className="text-[10px] px-1 bg-green-900/30 text-green-400 rounded">S</span>}
                                </div>
                                <div className="text-gray-500 truncate" title={cookie.value}>{cookie.value}</div>
                                {cookie.path !== '/' && <div className="text-gray-600">path: {cookie.path}</div>}
                                {cookie.expires && (
                                  <div className={`${new Date(cookie.expires).getTime() < Date.now() ? 'text-red-400' : 'text-gray-600'}`}>
                                    exp: {new Date(cookie.expires).toLocaleString()}
                                  </div>
                                )}
                              </div>
                              <button
                                className="p-0.5 hover:bg-secondary rounded text-gray-400 hover:text-red-400 shrink-0"
                                onClick={() => {
                                  setCookieJar(prev => prev.filter(c =>
                                    !(c.domain === cookie.domain && c.name === cookie.name && c.path === cookie.path)
                                  ));
                                }}
                                title="Remove cookie"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    <button
                      className="mt-1 text-xs text-red-400 hover:text-red-300 p-1 self-start"
                      onClick={() => setCookieJar([])}
                    >
                      Clear All Cookies
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      {col.expanded && (
        <div className="flex flex-col gap-0.5 mt-0.5" style={{ marginLeft: `${depth * 12 + 16}px`, borderLeft: '1px solid var(--color-border, #333)', paddingLeft: '8px' }}>
          {col.children.map(child => (
            <CollectionNode
              key={child.id}
              col={child}
              depth={0}
              toggleCollection={toggleCollection}
              addSubfolder={addSubfolder}
              deleteCollection={deleteCollection}
              deleteRequest={deleteRequest}
              startRename={startRename}
              renamingFolderId={renamingFolderId}
              renameValue={renameValue}
              setRenameValue={setRenameValue}
              finishRename={finishRename}
              handleNewTab={handleNewTab}
            />
          ))}
          {col.requests.map(req => (
            <div
              key={req.id}
              className="flex items-center gap-2 p-1 cursor-pointer hover:bg-secondary rounded text-xs text-gray-300 group"
              onClick={() => handleNewTab({ ...req, id: undefined })}
            >
              <span className={`font-bold shrink-0 ${req.method === 'GET' ? 'text-green-400' : req.method === 'POST' ? 'text-yellow-400' : req.method === 'DELETE' ? 'text-red-400' : 'text-blue-400'}`}>
                {req.method}
              </span>
              <span className="truncate flex-1">{req.name}</span>
              <button
                className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-background rounded text-gray-400 hover:text-red-400 transition-opacity shrink-0"
                onClick={(e) => { e.stopPropagation(); deleteRequest(col.id, req.id); }}
                title="Delete Request"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {col.children.length === 0 && col.requests.length === 0 && (
            <span className="text-xs text-gray-500 italic p-1">Empty</span>
          )}
        </div>
      )}
    </div>
  );
}

function App() {
  const [tabs, setTabs] = useState<RequestTab[]>([createBlankTab()]);
  const [activeTabId, setActiveTabId] = useState<string>('');

  // Advanced: History, Environments, Collections
  const [history, setHistory] = useState<any[]>([]);
  const [sidebarTab, setSidebarTab] = useState<'Collections' | 'History' | 'Env' | 'CookieJar'>('Collections');
  const [envs, setEnvs] = useState([{ key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', enabled: true }]);
  const [cookieJar, setCookieJar] = useState<CookieJarEntry[]>([]);
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true);
  const [collections, setCollections] = useState<Collection[]>([{ id: 'c1', name: 'My First Collection', requests: [], children: [], expanded: true }]);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Modals
  const [showSnippet, setShowSnippet] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveReqName, setSaveReqName] = useState('');
  const [saveColId, setSaveColId] = useState('c1');
  const [newColName, setNewColName] = useState('');

  // Helper: recursively update a collection node by id
  const updateCollectionById = (cols: Collection[], id: string, updater: (c: Collection) => Collection): Collection[] => {
    return cols.map(c => {
      if (c.id === id) return updater(c);
      return { ...c, children: updateCollectionById(c.children, id, updater) };
    });
  };

  // Helper: recursively find a collection by id
  const findCollectionById = (cols: Collection[], id: string): Collection | undefined => {
    for (const c of cols) {
      if (c.id === id) return c;
      const found = findCollectionById(c.children, id);
      if (found) return found;
    }
    return undefined;
  };

  // Helper: recursively remove a collection by id
  const removeCollectionById = (cols: Collection[], id: string): Collection[] => {
    return cols
      .filter(c => c.id !== id)
      .map(c => ({ ...c, children: removeCollectionById(c.children, id) }));
  };

  // Helper: flatten collections for dropdown (with indented names)
  const flattenCollections = (cols: Collection[], depth = 0): { id: string; name: string; depth: number }[] => {
    const result: { id: string; name: string; depth: number }[] = [];
    for (const c of cols) {
      result.push({ id: c.id, name: c.name, depth });
      result.push(...flattenCollections(c.children, depth + 1));
    }
    return result;
  };

  // Extract domain from URL
  const getDomainFromUrl = (url: string): string => {
    try {
      const u = new URL(url);
      return u.hostname;
    } catch {
      return '';
    }
  };

  // Parse a set-cookie header string into a CookieJarEntry
  const parseSetCookie = (header: string, requestUrl: string): CookieJarEntry | null => {
    const parts = header.split(';').map(p => p.trim());
    if (parts.length === 0) return null;

    const [nameValue, ...attrs] = parts;
    const eqIndex = nameValue.indexOf('=');
    if (eqIndex === -1) return null;

    const name = nameValue.substring(0, eqIndex).trim();
    const value = nameValue.substring(eqIndex + 1).trim();
    if (!name) return null;

    let domain = getDomainFromUrl(requestUrl);
    let path = '/';
    let expires: string | undefined;
    let httpOnly = false;
    let secure = false;

    for (const attr of attrs) {
      const lower = attr.toLowerCase();
      if (lower.startsWith('domain=')) {
        domain = attr.substring(7).trim().replace(/^\./, '');
      } else if (lower.startsWith('path=')) {
        path = attr.substring(5).trim();
      } else if (lower.startsWith('expires=')) {
        expires = attr.substring(8).trim();
      } else if (lower.startsWith('max-age=')) {
        const seconds = parseInt(attr.substring(8).trim(), 10);
        if (!isNaN(seconds)) {
          expires = new Date(Date.now() + seconds * 1000).toUTCString();
        }
      } else if (lower === 'httponly') {
        httpOnly = true;
      } else if (lower === 'secure') {
        secure = true;
      }
    }

    return { domain, name, value, path, expires, httpOnly, secure, enabled: true };
  };

  // Merge new cookies into the jar (upsert by domain+name+path)
  const mergeCookiesIntoJar = (newCookies: CookieJarEntry[]) => {
    setCookieJar(prev => {
      const updated = [...prev];
      for (const nc of newCookies) {
        // Check if expired
        if (nc.expires && new Date(nc.expires).getTime() < Date.now()) {
          // Remove expired cookie from jar
          const idx = updated.findIndex(c => c.domain === nc.domain && c.name === nc.name && c.path === nc.path);
          if (idx !== -1) updated.splice(idx, 1);
          continue;
        }
        const existingIdx = updated.findIndex(c => c.domain === nc.domain && c.name === nc.name && c.path === nc.path);
        if (existingIdx !== -1) {
          updated[existingIdx] = { ...updated[existingIdx], value: nc.value, expires: nc.expires, httpOnly: nc.httpOnly, secure: nc.secure };
        } else {
          updated.push(nc);
        }
      }
      return updated;
    });
  };

  // Get cookies that match a given URL
  const getCookiesForUrl = (url: string): CookieJarEntry[] => {
    const domain = getDomainFromUrl(url);
    if (!domain) return [];
    let urlPath = '/';
    try { urlPath = new URL(url).pathname; } catch { /* ignore */ }

    return cookieJar.filter(c => {
      if (!c.enabled) return false;
      // Check if expired
      if (c.expires && new Date(c.expires).getTime() < Date.now()) return false;
      // Domain match: exact or subdomain
      const domainMatch = domain === c.domain || domain.endsWith('.' + c.domain);
      // Path match
      const pathMatch = urlPath.startsWith(c.path);
      return domainMatch && pathMatch;
    });
  };

  // Determine active tab
  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    // If we loaded and no active tab is set, set it to the first tab
    if (!activeTabId && tabs.length > 0) {
      setActiveTabId(tabs[0].id);
    }
  }, [tabs, activeTabId]);

  const updateActiveTab = (updates: Partial<RequestTab>) => {
    if (!activeTab) return;
    setTabs(prev => prev.map(t => t.id === activeTab.id ? { ...t, ...updates } : t));
  };

  const handleNewTab = (req?: Partial<RequestTab>) => {
    const newTab = { ...createBlankTab(), ...req, id: 't' + Date.now() + Math.random().toString(36).substr(2, 9) };
    setTabs(prev => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  const handleCloseTab = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    let newTabs = tabs.filter(t => t.id !== id);
    if (newTabs.length === 0) {
      const blank = createBlankTab();
      newTabs = [blank];
      setActiveTabId(blank.id);
    } else if (activeTabId === id) {
      setActiveTabId(newTabs[newTabs.length - 1].id);
    }
    setTabs(newTabs);
  };

  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      const message = event.data;
      switch (message.command) {
        case 'loadState':
          if (message.state.collections) {
            // Migrate old collections that don't have children property
            const migrateCollections = (cols: Collection[]): Collection[] =>
              cols.map(c => ({ ...c, children: migrateCollections(c.children || []) }));
            setCollections(migrateCollections(message.state.collections));
          }
          if (message.state.history) setHistory(message.state.history);
          if (message.state.envs) setEnvs(message.state.envs);
          if (message.state.cookieJar) setCookieJar(message.state.cookieJar);
          if (message.state.autoCaptureEnabled !== undefined) setAutoCaptureEnabled(message.state.autoCaptureEnabled);
          if (message.state.tabs && message.state.tabs.length > 0) {
             setTabs(message.state.tabs);
             setActiveTabId(message.state.activeTabId || message.state.tabs[0].id);
          }
          break;
        case 'response':
          setTabs(prev => {
            const targetId = message.tabId || prev.find(t => t.loading)?.id;
            return prev.map(t => t.id === targetId ? { ...t, response: message.data, loading: false } : t);
          });
          // Auto-capture set-cookie headers into cookie jar
          if (autoCaptureEnabled && message.data?.setCookies?.length > 0 && message.data?.requestUrl) {
            const newCookies: CookieJarEntry[] = [];
            for (const header of message.data.setCookies) {
              const parsed = parseSetCookie(header, message.data.requestUrl);
              if (parsed) newCookies.push(parsed);
            }
            if (newCookies.length > 0) {
              mergeCookiesIntoJar(newCookies);
            }
          }
          break;
        case 'responseError':
          setTabs(prev => {
            const targetId = message.tabId || prev.find(t => t.loading)?.id;
            return prev.map(t => t.id === targetId ? { ...t, response: { error: message.error }, loading: false } : t);
          });
          break;
        case 'postmanFileContent':
          try {
            const parsed = JSON.parse(message.data);
            const imported = parsePostmanCollection(parsed);
            if (imported) {
              setCollections(prev => [...prev, imported]);
              setSidebarTab('Collections');
            }
          } catch {
            // Invalid JSON - silently ignore
          }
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
      state: { collections, history, envs, tabs, activeTabId, cookieJar, autoCaptureEnabled } 
    });
  }, [collections, history, envs, tabs, activeTabId, cookieJar, autoCaptureEnabled]);

  const applyEnvs = (str: string) => {
    if (!str) return str;
    let result = str;
    envs.forEach(e => {
      if (e.enabled && e.key) {
        result = result.replace(new RegExp(`{{${e.key}}}`, 'g'), e.value);
      }
    });
    return result;
  };

  const getFinalConfig = (tab: RequestTab) => {
    const finalUrl = applyEnvs(tab.url);

    const paramsObj = tab.params.reduce((acc, curr) => {
      if (curr.enabled && curr.key) acc[applyEnvs(curr.key)] = applyEnvs(curr.value);
      return acc;
    }, {} as Record<string, string>);

    const headersObj = tab.headers.reduce((acc, curr) => {
      if (curr.enabled && curr.key) acc[applyEnvs(curr.key)] = applyEnvs(curr.value);
      return acc;
    }, {} as Record<string, string>);

    const cookieStr = tab.cookies
      .filter(c => c.enabled && c.key)
      .map(c => `${applyEnvs(c.key)}=${applyEnvs(c.value)}`)
      .join('; ');

    // Also include matching cookies from the cookie jar
    const jarCookies = getCookiesForUrl(finalUrl);
    const jarCookieStr = jarCookies
      .map(c => `${c.name}=${c.value}`)
      .join('; ');

    const combinedCookieStr = [cookieStr, jarCookieStr].filter(Boolean).join('; ');

    if (combinedCookieStr) {
      headersObj['Cookie'] = combinedCookieStr;
    }

    if (tab.authType === 'bearer' && tab.bearerToken) {
      headersObj['Authorization'] = `Bearer ${applyEnvs(tab.bearerToken)}`;
    } else if (tab.authType === 'basic' && (tab.basicUser || tab.basicPass)) {
      headersObj['Authorization'] = `Basic ${btoa(applyEnvs(tab.basicUser) + ':' + applyEnvs(tab.basicPass))}`;
    }

    let parsedBody = undefined;
    if (tab.method !== 'GET' && tab.method !== 'HEAD') {
      try {
        parsedBody = tab.body ? JSON.parse(applyEnvs(tab.body)) : undefined;
      } catch (e) {
        parsedBody = applyEnvs(tab.body);
      }
    }

    return { finalUrl, paramsObj, headersObj, parsedBody };
  };

  const handleSend = () => {
    if (!activeTab) return;
    
    updateActiveTab({ loading: true, response: null });

    const { finalUrl, paramsObj, headersObj, parsedBody } = getFinalConfig(activeTab);

    setHistory(prev => [{ method: activeTab.method, url: finalUrl, time: new Date().toLocaleTimeString() }, ...prev]);

    vscode.postMessage({
      command: 'executeRequest',
      tabId: activeTab.id,
      request: {
        method: activeTab.method,
        url: finalUrl,
        headers: headersObj,
        params: paramsObj,
        body: parsedBody,
      }
    });
  };

  const handleSaveRequest = () => {
    if (!saveReqName || !activeTab) return;

    let targetColId = saveColId;
    let newCollections = [...collections];

    // Create new collection at root if asked
    if (targetColId === 'NEW' && newColName) {
      targetColId = 'c' + Date.now();
      newCollections.push({
        id: targetColId,
        name: newColName,
        requests: [],
        children: [],
        expanded: true
      });
    }

    const newReq: SavedRequest = {
      id: 'r' + Date.now(),
      name: saveReqName,
      method: activeTab.method, 
      url: activeTab.url, 
      params: [...activeTab.params], 
      headers: [...activeTab.headers], 
      cookies: [...activeTab.cookies], 
      body: activeTab.body,
      authType: activeTab.authType, 
      bearerToken: activeTab.bearerToken, 
      basicUser: activeTab.basicUser, 
      basicPass: activeTab.basicPass
    };

    newCollections = updateCollectionById(newCollections, targetColId, c => ({
      ...c,
      requests: [...c.requests, newReq],
      expanded: true
    }));

    setCollections(newCollections);
    
    // Update current tab name to reflect saved name
    updateActiveTab({ name: saveReqName });
    
    setShowSaveModal(false);
    setSaveReqName('');
    setNewColName('');
  };

  const toggleCollection = (id: string) => {
    setCollections(prev => updateCollectionById(prev, id, c => ({ ...c, expanded: !c.expanded })));
  };

  const addSubfolder = (parentId: string) => {
    const newFolder: Collection = {
      id: 'c' + Date.now() + Math.random().toString(36).substr(2, 5),
      name: 'New Folder',
      requests: [],
      children: [],
      expanded: true
    };
    setCollections(prev => updateCollectionById(prev, parentId, c => ({
      ...c,
      children: [...c.children, newFolder],
      expanded: true
    })));
    // Start renaming the new folder
    setRenamingFolderId(newFolder.id);
    setRenameValue('New Folder');
  };

  const deleteCollection = (id: string) => {
    setCollections(prev => removeCollectionById(prev, id));
  };

  const startRename = (id: string, currentName: string) => {
    setRenamingFolderId(id);
    setRenameValue(currentName);
  };

  const finishRename = () => {
    if (renamingFolderId && renameValue.trim()) {
      setCollections(prev => updateCollectionById(prev, renamingFolderId, c => ({ ...c, name: renameValue.trim() })));
    }
    setRenamingFolderId(null);
    setRenameValue('');
  };

  const deleteRequest = (colId: string, reqId: string) => {
    setCollections(prev => updateCollectionById(prev, colId, c => ({
      ...c,
      requests: c.requests.filter(r => r.id !== reqId)
    })));
  };

  const generateCurlSnippet = () => {
    if (!activeTab) return '';
    const { finalUrl, paramsObj, headersObj, parsedBody } = getFinalConfig(activeTab);

    let urlWithParams = finalUrl;
    const searchParams = new URLSearchParams(paramsObj).toString();
    if (searchParams) {
      urlWithParams += (urlWithParams.includes('?') ? '&' : '?') + searchParams;
    }

    let curl = `curl --request ${activeTab.method} \\\n  --url '${urlWithParams}'`;

    Object.entries(headersObj).forEach(([k, v]) => {
      curl += ` \\\n  --header '${k}: ${v}'`;
    });

    if (parsedBody && activeTab.method !== 'GET' && activeTab.method !== 'HEAD') {
      curl += ` \\\n  --data '${JSON.stringify(parsedBody)}'`;
    }

    return curl;
  };

  const renderKeyValueEditor = (items: any[], updateField: string) => {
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
                updateActiveTab({ [updateField]: newItems });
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
                updateActiveTab({ [updateField]: newItems });
              }}
            />
            <input
              className="flex-1 bg-input border border-input-border p-1 text-sm outline-none focus:border-primary"
              placeholder="Value"
              value={item.value}
              onChange={(e) => {
                const newItems = [...items];
                newItems[index].value = e.target.value;
                updateActiveTab({ [updateField]: newItems });
              }}
            />
            <button
              className="p-1 hover:bg-secondary rounded text-gray-400 hover:text-red-400"
              onClick={() => {
                const newItems = items.filter((_, i) => i !== index);
                updateActiveTab({ [updateField]: newItems.length ? newItems : [{ key: '', value: '', enabled: true }] });
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <button
          className="self-start mt-2 text-sm flex items-center gap-1 text-primary hover:text-primary-hover"
          onClick={() => updateActiveTab({ [updateField]: [...items, { key: '', value: '', enabled: true }] })}
        >
          <Plus size={16} /> Add Row
        </button>
      </div>
    );
  };

  if (!activeTab) return null;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background text-foreground text-sm font-sans">

      {/* Main Container */}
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
            <button
              className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${sidebarTab === 'CookieJar' ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
              onClick={() => setSidebarTab('CookieJar')}
            >
              <Cookie size={14} /> Jar
            </button>
          </div>
          <div className="flex-1 overflow-auto p-2">
            {sidebarTab === 'Collections' && (
              <div className="flex flex-col gap-1">
                {collections.map(col => (
                  <CollectionNode
                    key={col.id}
                    col={col}
                    depth={0}
                    toggleCollection={toggleCollection}
                    addSubfolder={addSubfolder}
                    deleteCollection={deleteCollection}
                    deleteRequest={deleteRequest}
                    startRename={startRename}
                    renamingFolderId={renamingFolderId}
                    renameValue={renameValue}
                    setRenameValue={setRenameValue}
                    finishRename={finishRename}
                    handleNewTab={handleNewTab}
                  />
                ))}
                <button
                  className="mt-2 text-xs flex items-center gap-1 text-primary hover:text-primary-hover p-1"
                  onClick={() => {
                    const newCol: Collection = {
                      id: 'c' + Date.now(),
                      name: 'New Collection',
                      requests: [],
                      children: [],
                      expanded: true
                    };
                    setCollections(prev => [...prev, newCol]);
                    setRenamingFolderId(newCol.id);
                    setRenameValue('New Collection');
                  }}
                >
                  <FolderPlus size={14} /> New Collection
                </button>
                <button
                  className="text-xs flex items-center gap-1 text-primary hover:text-primary-hover p-1"
                  onClick={() => vscode.postMessage({ command: 'importPostman' })}
                >
                  <Upload size={14} /> Import Postman
                </button>
              </div>
            )}
            {sidebarTab === 'History' && (
              <div className="flex flex-col gap-1">
                {history.map((h, i) => (
                  <div key={i} className="p-2 border border-border bg-background rounded flex flex-col gap-1 text-xs cursor-pointer hover:border-primary" onClick={() => handleNewTab({ method: h.method, url: h.url })}>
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
                <div className="flex flex-col gap-2 p-2">
                  {envs.map((item, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) => {
                          const newItems = [...envs];
                          newItems[index].enabled = e.target.checked;
                          setEnvs(newItems);
                        }}
                        className="accent-primary"
                      />
                      <input
                        className="flex-1 bg-input border border-input-border p-1 text-sm outline-none focus:border-primary"
                        placeholder="Key"
                        value={item.key}
                        onChange={(e) => {
                          const newItems = [...envs];
                          newItems[index].key = e.target.value;
                          setEnvs(newItems);
                        }}
                      />
                      <input
                        className="flex-1 bg-input border border-input-border p-1 text-sm outline-none focus:border-primary"
                        placeholder="Value"
                        value={item.value}
                        onChange={(e) => {
                          const newItems = [...envs];
                          newItems[index].value = e.target.value;
                          setEnvs(newItems);
                        }}
                      />
                      <button
                        className="p-1 hover:bg-secondary rounded text-gray-400 hover:text-red-400"
                        onClick={() => {
                          const newItems = envs.filter((_, i) => i !== index);
                          setEnvs(newItems.length ? newItems : [{ key: '', value: '', enabled: true }]);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  <button
                    className="self-start mt-2 text-sm flex items-center gap-1 text-primary hover:text-primary-hover"
                    onClick={() => setEnvs([...envs, { key: '', value: '', enabled: true }])}
                  >
                    <Plus size={16} /> Add Row
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          
          {/* Tab Bar */}
          <div className="flex bg-secondary/10 border-b border-border overflow-x-auto hide-scrollbar">
            {tabs.map(tab => (
              <div 
                key={tab.id}
                className={`flex items-center gap-2 px-4 py-2 border-r border-border cursor-pointer min-w-[120px] max-w-[200px] transition-colors ${activeTabId === tab.id ? 'bg-background border-t-2 border-t-primary' : 'hover:bg-secondary/30 border-t-2 border-t-transparent text-gray-400'}`}
                onClick={() => setActiveTabId(tab.id)}
              >
                <span className={`font-bold text-xs ${tab.method === 'GET' ? 'text-green-400' : tab.method === 'POST' ? 'text-yellow-400' : tab.method === 'DELETE' ? 'text-red-400' : 'text-blue-400'}`}>
                  {tab.method}
                </span>
                <span className="truncate text-xs flex-1">{tab.name || tab.url || 'Untitled Request'}</span>
                <button 
                  className="p-1 hover:bg-secondary rounded-full"
                  onClick={(e) => handleCloseTab(e, tab.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            <button 
              className="px-4 py-2 hover:bg-secondary/30 text-gray-400 hover:text-foreground flex items-center"
              onClick={() => handleNewTab()}
            >
              <Plus size={16} />
            </button>
          </div>

          {/* Top Config Bar */}
          <div className="flex p-4 gap-2 border-b border-border bg-secondary/30 items-center">
            <select
              className="bg-input border border-input-border p-2 font-bold focus:outline-none focus:border-primary w-28"
              value={activeTab.method}
              onChange={e => updateActiveTab({ method: e.target.value })}
            >
              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              className="flex-1 bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
              placeholder="Enter request URL (use {{var}} for environment variables)"
              value={activeTab.url}
              onChange={e => updateActiveTab({ url: e.target.value })}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
            />
            <button
              className="bg-primary hover:bg-primary-hover text-white px-6 py-2 flex items-center gap-2 font-semibold transition-colors disabled:opacity-50"
              onClick={handleSend}
              disabled={activeTab.loading}
            >
              {activeTab.loading ? 'Sending...' : <><Send size={16} /> Send</>}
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

          <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-w-0">
            {/* Request Config Area */}
            <div className="flex-1 flex flex-col border-r border-border min-w-0">
              <div className="flex border-b border-border bg-secondary/20">
                {['Params', 'Headers', 'Cookies', 'Body', 'Auth'].map(tab => (
                  <button
                    key={tab}
                    className={`px-4 py-2 border-b-2 transition-colors ${activeTab.activeConfigTab === tab ? 'border-primary text-primary font-semibold' : 'border-transparent text-gray-400 hover:text-foreground'}`}
                    onClick={() => updateActiveTab({ activeConfigTab: tab })}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-auto p-2">
                {activeTab.activeConfigTab === 'Params' && renderKeyValueEditor(activeTab.params, 'params')}
                {activeTab.activeConfigTab === 'Headers' && renderKeyValueEditor(activeTab.headers, 'headers')}
                {activeTab.activeConfigTab === 'Cookies' && renderKeyValueEditor(activeTab.cookies, 'cookies')}
                {activeTab.activeConfigTab === 'Body' && (
                  <textarea
                    className="w-full h-full bg-input border border-input-border p-3 font-mono text-xs outline-none focus:border-primary resize-none"
                    value={activeTab.body}
                    onChange={e => updateActiveTab({ body: e.target.value })}
                    spellCheck="false"
                  />
                )}
                {activeTab.activeConfigTab === 'Auth' && (
                  <div className="flex flex-col gap-4 p-4">
                    <select
                      className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary w-48"
                      value={activeTab.authType}
                      onChange={e => updateActiveTab({ authType: e.target.value })}
                    >
                      <option value="none">No Auth</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">Basic Auth</option>
                    </select>

                    {activeTab.authType === 'bearer' && (
                      <div className="flex flex-col gap-2">
                        <label className="text-gray-400 text-xs font-bold">Token</label>
                        <input
                          type="text"
                          className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                          placeholder="Token"
                          value={activeTab.bearerToken}
                          onChange={e => updateActiveTab({ bearerToken: e.target.value })}
                        />
                      </div>
                    )}

                    {activeTab.authType === 'basic' && (
                      <div className="flex flex-col gap-2">
                        <label className="text-gray-400 text-xs font-bold">Username</label>
                        <input
                          type="text"
                          className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                          placeholder="Username"
                          value={activeTab.basicUser}
                          onChange={e => updateActiveTab({ basicUser: e.target.value })}
                        />
                        <label className="text-gray-400 text-xs font-bold mt-2">Password</label>
                        <input
                          type="password"
                          className="bg-input border border-input-border p-2 focus:outline-none focus:border-primary font-mono text-xs"
                          placeholder="Password"
                          value={activeTab.basicPass}
                          onChange={e => updateActiveTab({ basicPass: e.target.value })}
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
                {activeTab.response && !activeTab.response.error && (
                  <>
                    <div className={`${activeTab.response.status >= 200 && activeTab.response.status < 300 ? 'text-green-500' : 'text-red-500'} font-bold`}>
                      {activeTab.response.status} {activeTab.response.statusText}
                    </div>
                    <div><span className="text-gray-500">Time:</span> {activeTab.response.time} ms</div>
                  </>
                )}
                {activeTab.response && activeTab.response.error && (
                  <div className="text-red-500 font-bold">Error</div>
                )}
              </div>
              <div className="flex-1 overflow-auto p-4">
                {!activeTab.response && !activeTab.loading && (
                  <div className="h-full flex items-center justify-center text-gray-500 flex-col gap-2">
                    <Play size={48} className="opacity-20" />
                    <p>Enter a URL and click Send to get a response</p>
                  </div>
                )}
                {activeTab.loading && (
                  <div className="h-full flex items-center justify-center text-primary">
                    Loading...
                  </div>
                )}
                {activeTab.response && !activeTab.response.error && (
                  <pre className="font-mono text-xs overflow-x-auto text-green-300 bg-black/20 p-4 rounded">
                    {typeof activeTab.response.data === 'object' ? JSON.stringify(activeTab.response.data, null, 2) : activeTab.response.data}
                  </pre>
                )}
                {activeTab.response && activeTab.response.error && (
                  <div className="text-red-400 bg-red-900/20 p-4 border border-red-900/50 rounded">
                    {activeTab.response.error}
                  </div>
                )}
              </div>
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
                  {flattenCollections(collections).map(c => (
                    <option key={c.id} value={c.id}>{'  '.repeat(c.depth) + (c.depth > 0 ? '└ ' : '') + c.name}</option>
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
