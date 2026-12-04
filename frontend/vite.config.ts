import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Build goes into backend/web/dist, served by the FastAPI app.
// In dev, API + MCP calls are proxied to the FastAPI server on :8080.
export default defineConfig({
  plugins: [react()],
  resolve: {
    // Preact instead of React (JS bundle
    // 225 kB -> 25 kB). Code still imports from 'react'; types come from
    // @types/react. Only hooks + createRoot are supported by preact/compat
    // here, so avoid React-only APIs (Server Components, use(), etc.).
    alias: {
      'react-dom/client': 'preact/compat/client',
      'react-dom': 'preact/compat',
      'react/jsx-runtime': 'preact/jsx-runtime',
      'react/jsx-dev-runtime': 'preact/jsx-dev-runtime',
      react: 'preact/compat',
    },
  },
  build: {
    outDir: '../backend/web/dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/mcp': 'http://127.0.0.1:8080',
    },
  },
})
