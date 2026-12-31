import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' keeps every asset path relative, so dist/ can be dropped at any
// folder in another app (or served from a subpath) without changes.
export default defineConfig({ plugins: [react()], base: './' })
