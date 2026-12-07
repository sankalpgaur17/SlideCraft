import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/',
      '**/coverage/',
      '.superpowers/',
      '**/node_modules/',
      'corpus/',
      '**/.next/',
      'apps/web/public/pdfjs/',
      'apps/web/out/',
      '**/.wrangler/',
      '**/next-env.d.ts',
      '**/test-results/',
      '**/playwright-report/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
