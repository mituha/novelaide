import { defineConfig } from 'vite';
import { readFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));

function copyCssPlugin() {
  return {
    name: 'copy-css',
    closeBundle() {
      const outDir = join(process.cwd(), 'dist-js');
      if (!existsSync(outDir)) {
        mkdirSync(outDir, { recursive: true });
      }
      const cssSrc = join(process.cwd(), 'guest-js', 'styles.css');
      const cssDest = join(outDir, 'styles.css');
      if (existsSync(cssSrc)) {
        copyFileSync(cssSrc, cssDest);
      }
    },
  };
}

export default defineConfig({
  plugins: [copyCssPlugin()],
  build: {
    outDir: 'dist-js',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: resolve(process.cwd(), 'guest-js/index.ts'),
      formats: ['es', 'cjs'],
      fileName: (format) => (format === 'es' ? 'index.js' : 'index.cjs'),
    },
    rollupOptions: {
      external: [
        /^@tauri-apps\/api/,
        /^@earendil-works\//,
        'react',
        'react-dom',
        'react/jsx-runtime',
        'lucide-react',
        ...Object.keys(pkg.dependencies || {}),
        ...Object.keys(pkg.peerDependencies || {}),
      ],
    },
  },
});
