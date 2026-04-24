export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: 'var(--vscode-editor-background)',
        foreground: 'var(--vscode-editor-foreground)',
        border: 'var(--vscode-panel-border)',
        primary: 'var(--vscode-button-background)',
        'primary-hover': 'var(--vscode-button-hoverBackground)',
        secondary: 'var(--vscode-editorWidget-background)',
        input: 'var(--vscode-input-background)',
        'input-border': 'var(--vscode-input-border)',
      }
    },
  },
  plugins: [],
}
