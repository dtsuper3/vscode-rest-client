import * as vscode from 'vscode';
import { RequestPanel } from './panels/RequestPanel';

export function activate(context: vscode.ExtensionContext) {
  const openCommand = vscode.commands.registerCommand('quick-api-client.open', () => {
    RequestPanel.render(context);
  });

  context.subscriptions.push(openCommand);
}

export function deactivate() {}
