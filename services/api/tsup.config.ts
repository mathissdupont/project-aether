import { defineConfig } from 'tsup';
import rootPackage from '../../package.json';
export default defineConfig({ entry: ['src/node.ts'], format: ['esm'], platform: 'node', target: 'node20', outDir: 'dist', sourcemap: true, clean: true, external: Object.keys(rootPackage.dependencies) });
