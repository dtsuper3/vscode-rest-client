import * as vscode from 'vscode';
import axios from 'axios';

export class RequestPanel {
  public static currentPanel: RequestPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private readonly _context: vscode.ExtensionContext;
  private _disposables: vscode.Disposable[] = [];

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this._panel = panel;
    this._context = context;
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    this._panel.webview.html = this._getWebviewContent(this._panel.webview, context.extensionUri);
    this._setWebviewMessageListener(this._panel.webview);
  }

  public static render(context: vscode.ExtensionContext) {
    if (RequestPanel.currentPanel) {
      RequestPanel.currentPanel._panel.reveal(vscode.ViewColumn.One);
    } else {
      const panel = vscode.window.createWebviewPanel(
        'restApiClient',
        'REST API Client',
        vscode.ViewColumn.One,
        {
          enableScripts: true,
          localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'webview-ui', 'dist')],
          retainContextWhenHidden: true
        }
      );
      RequestPanel.currentPanel = new RequestPanel(panel, context);
    }
  }

  public dispose() {
    RequestPanel.currentPanel = undefined;
    this._panel.dispose();
    while (this._disposables.length) {
      const disposable = this._disposables.pop();
      if (disposable) {
        disposable.dispose();
      }
    }
  }

  private _getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri) {
    // The path to the generated HTML from Vite
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'webview-ui', 'dist', 'assets', 'index.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'webview-ui', 'dist', 'assets', 'index.css'));

    // Use a nonce for security
    const nonce = getNonce();

    return `<!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src *;">
          <title>REST API Client</title>
          <script type="module" crossorigin src="${scriptUri}" nonce="${nonce}"></script>
          <link rel="stylesheet" crossorigin href="${styleUri}">
        </head>
        <body>
          <div id="root"></div>
        </body>
      </html>
    `;
  }

  private _setWebviewMessageListener(webview: vscode.Webview) {
    webview.onDidReceiveMessage(
      async (message: any) => {
        const command = message.command;
        const text = message.text;

        switch (command) {
          case 'executeRequest':
            try {
              const { method, url, headers, params, body } = message.request;
              const tabId = message.tabId;
              const startTime = Date.now();
              const response = await axios({
                method,
                url,
                headers,
                params,
                data: body,
                validateStatus: () => true // Resolve on all statuses
              });
              const time = Date.now() - startTime;
              
              // Extract set-cookie headers
              const setCookieHeaders: string[] = [];
              const rawSetCookie = response.headers['set-cookie'];
              if (rawSetCookie) {
                if (Array.isArray(rawSetCookie)) {
                  setCookieHeaders.push(...rawSetCookie);
                } else {
                  setCookieHeaders.push(rawSetCookie);
                }
              }

              webview.postMessage({
                command: 'response',
                tabId,
                data: {
                  status: response.status,
                  statusText: response.statusText,
                  headers: response.headers,
                  setCookies: setCookieHeaders,
                  data: response.data,
                  time,
                  requestUrl: url
                }
              });
            } catch (error: any) {
              webview.postMessage({
                command: 'responseError',
                tabId: message.tabId,
                error: error.message
              });
            }
            return;
          case 'saveState':
            this._context.workspaceState.update('restApiClientState', message.state);
            return;
          case 'ready':
            const savedState = this._context.workspaceState.get('restApiClientState');
            if (savedState) {
              webview.postMessage({ command: 'loadState', state: savedState });
            }
            return;
          case 'importPostman':
            try {
              const fileUris = await vscode.window.showOpenDialog({
                canSelectFiles: true,
                canSelectFolders: false,
                canSelectMany: false,
                filters: { 'JSON Files': ['json'] },
                title: 'Import Postman Collection'
              });
              if (fileUris && fileUris.length > 0) {
                const fileContent = await vscode.workspace.fs.readFile(fileUris[0]);
                const jsonString = Buffer.from(fileContent).toString('utf8');
                webview.postMessage({ command: 'postmanFileContent', data: jsonString });
              }
            } catch (error: any) {
              vscode.window.showErrorMessage(`Failed to import Postman collection: ${error.message}`);
            }
            return;
        }
      },
      undefined,
      this._disposables
    );
  }
}

function getNonce() {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
