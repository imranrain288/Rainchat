import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
const builtAt = new Date().toISOString();
const appBuildVersion = process.env.VITE_APP_VERSION || `${pkg.version}-${Date.now()}`;

const emitVersionJsonPlugin = () => ({
    name: 'emit-version-json',
    generateBundle() {
        this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(
                {
                    version: appBuildVersion,
                    builtAt,
                    message: 'Conversa has been updated with new features and improvements.',
                },
                null,
                2
            ),
        });
    },
});

export default defineConfig({
    base: process.env.VERCEL ? '/' : '',
    define: {
        __CONVERSA_APP_VERSION__: JSON.stringify(appBuildVersion),
    },
    plugins: [react(), emitVersionJsonPlugin()],
    server: {
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:5000',
                changeOrigin: true,
                timeout: 60000,
                proxyTimeout: 60000,
            },
            '/uploads': {
                target: 'http://127.0.0.1:5000',
                changeOrigin: true,
            },
            '/socket.io': {
                target: 'http://127.0.0.1:5000',
                changeOrigin: true,
                ws: true,
            },
        },
    },
});
